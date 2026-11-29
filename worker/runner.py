"""One invoice and one page per process; Redis delivery + PostgreSQL execution lock."""
import hashlib
import json
import logging
import os
import resource
import signal
import socket
import time
import uuid
from contextlib import contextmanager

import boto3
import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
import redis
import pymupdf as fitz
from worker.engines import inspect_page, ocr_region, classify, extract_fields, readiness

logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(message)s')
STREAM, GROUP = 'invoice:runs', 'invoice-workers'
STOP = False


def stop(*_):
    global STOP
    STOP = True


def connect():
    return psycopg.connect(os.environ['DATABASE_URL'], autocommit=True, row_factory=dict_row)


def emit(c, run, kind, payload):
    seq = c.execute('UPDATE users SET event_seq=event_seq+1 WHERE id=%s RETURNING event_seq', (run['user_id'],)).fetchone()['event_seq']
    c.execute('INSERT INTO events(user_id,seq,type,document_id,run_id,payload) VALUES(%s,%s,%s,%s,%s,%s)',
              (run['user_id'], seq, kind, run['document_id'], run['id'], Jsonb(payload)))


def notify(r, run):
    try:
        r.publish(f"events:{run['user_id']}", '1')
    except redis.RedisError:
        pass


def stage(c, r, run, name, scope, result, extra=None):
    with c.transaction():
        c.execute('INSERT INTO stages(run_id,stage,scope,result) VALUES(%s,%s,%s,%s) ON CONFLICT(run_id,stage,scope) DO NOTHING', (run['id'], name, scope, Jsonb(result)))
        c.execute('UPDATE runs SET active_stage=%s WHERE id=%s', (name, run['id']))
        if extra:
            extra()
        emit(c, run, 'run.progress', {'stage': name, 'scope': scope})
    notify(r, run)


def cached(c, run, name, scope):
    row = c.execute('SELECT result FROM stages WHERE run_id=%s AND stage=%s AND scope=%s', (run['id'], name, scope)).fetchone()
    return row['result'] if row else None


def put(s3, key, data):
    s3.put_object(Bucket=os.environ.get('MINIO_BUCKET', 'invoices'), Key=key, Body=data, ContentType='image/png')


@contextmanager
def open_page(s3, page):
    body = s3.get_object(Bucket=os.environ.get('MINIO_BUCKET', 'invoices'), Key=page['object_key'])['Body']
    try:
        data = body.read()
    finally:
        body.close()
    source = fitz.open(stream=data, filetype='pdf' if page['mime'] == 'application/pdf' else 'png' if page['mime'] == 'image/png' else 'jpeg')
    pdf = source
    try:
        if page['mime'] != 'application/pdf':
            pdf = fitz.open('pdf', source.convert_to_pdf())
        yield pdf[page['original_page'] - 1]
    finally:
        if pdf is not source:
            pdf.close()
        source.close()


def process(c, r, s3, run):
    cfg = run['config']
    segment_started = time.monotonic()
    with c.transaction():
        c.execute("UPDATE runs SET status='running',active_stage='inspection',started_at=COALESCE(started_at,now()) WHERE id=%s", (run['id'],))
        emit(c, run, 'run.resumed' if run['status'] == 'running' else 'run.started', {'status': 'running', 'stage': 'inspection'})
    notify(r, run)
    pages = c.execute('SELECT p.*,f.object_key,f.mime FROM pages p JOIN files f ON f.id=p.file_id WHERE p.document_id=%s ORDER BY p.position', (run['document_id'],)).fetchall()
    findings = []
    for page_info in pages:
        if STOP:
            return False
        page_id = str(page_info['id'])
        finding = cached(c, run, 'page', page_id)
        if finding is not None:
            findings.append(finding)
            continue
        with open_page(s3, page_info) as page:
            inspection = cached(c, run, 'inspection', page_id)
            if inspection is None:
                inspection = inspect_page(page, cfg)
                preview_key = f"{run['user_id']}/{run['document_id']}/previews/{page_id}.png"
                dpi = min(cfg['inspection']['preview_dpi'], (25_000_000 / max(1, page.rect.get_area())) ** .5 * 72)
                put(s3, preview_key, page.get_pixmap(dpi=max(10, int(dpi)), alpha=False).tobytes('png'))
                stage(c, r, run, 'inspection', page_id, inspection,
                      lambda: c.execute('UPDATE pages SET preview_key=%s WHERE id=%s', (preview_key, page_id)))
            regions = list(inspection['regions'])
            warnings, skipped = [], False
            for index, bbox in enumerate(inspection['ocr_regions']):
                if STOP:
                    return False
                scope = f'{page_id}:{index}'
                result = cached(c, run, 'ocr', scope)
                if result is None:
                    # Commit the active stage before the blocking external call.
                    with c.transaction():
                        c.execute("UPDATE runs SET active_stage='ocr' WHERE id=%s", (run['id'],))
                        emit(c, run, 'run.stage', {'stage': 'ocr', 'page_id': page_id, 'region_index': index})
                    notify(r, run)
                    result = ocr_region(page, bbox, cfg)
                    stage(c, r, run, 'ocr', scope, result)
                regions.extend(result['regions'])
                warnings.extend(result['warnings'])
                skipped = skipped or result['skipped']
            finding = {'page_id': page_id, 'classification': inspection['classification'], 'text': '\n'.join(x['text'] for x in regions), 'regions': regions, 'warnings': warnings, 'skipped': skipped}
            stage(c, r, run, 'page', page_id, finding, lambda: c.execute('INSERT INTO page_findings(run_id,page_id,classification,text,regions,warnings,skipped) VALUES(%s,%s,%s,%s,%s,%s,%s) ON CONFLICT(run_id,page_id) DO NOTHING',
                (run['id'], page_id, finding['classification'], finding['text'], Jsonb(regions), Jsonb(warnings), skipped)))
            findings.append(finding)
    if STOP:
        return False
    classification = cached(c, run, 'classification', 'document')
    if classification is None:
        with c.transaction():
            c.execute("UPDATE runs SET active_stage='classification' WHERE id=%s", (run['id'],))
            emit(c, run, 'run.stage', {'stage': 'classification'})
        notify(r, run)
        classification = classify(findings, cfg)
        stage(c, r, run, 'classification', 'document', classification)
    fields = extract_fields(findings, classification, cfg)
    # Deterministic IDs and object keys make replay safe after a crash before commit.
    if cached(c, run, 'extraction', 'document') is None:
        for f in fields:
            f['id'] = str(uuid.uuid5(uuid.UUID(str(run['id'])), f['name']))
            info = next(p for p in pages if str(p['id']) == f['page_id'])
            with open_page(s3, info) as page:
                clip = fitz.Rect(f['region']['bbox']) & page.rect
                if not clip.is_empty:
                    key = f"{run['user_id']}/{run['document_id']}/evidence/{run['id']}/{f['id']}.png"
                    put(s3, key, page.get_pixmap(matrix=fitz.Matrix(1.5, 1.5), clip=clip, alpha=False).tobytes('png'))
                    f['crop_key'] = key
        def save_fields():
            for f in fields:
                c.execute('INSERT INTO fields(id,run_id,page_id,name,machine_value,confidence,region,crop_key) VALUES(%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT(run_id,name) DO NOTHING',
                    (f['id'], run['id'], f['page_id'], f['name'], f['machine_value'], f['confidence'], Jsonb(f['region']), f.get('crop_key')))
        stage(c, r, run, 'extraction', 'document', {'fields': fields}, save_fields)
    ready = readiness(findings, classification, fields, cfg)
    with c.transaction():
        c.execute("INSERT INTO stages(run_id,stage,scope,result) VALUES(%s,'performance','document',%s) ON CONFLICT DO NOTHING", (run['id'], Jsonb({'execution_segment_seconds': round(time.monotonic() - segment_started, 3), 'worker_lifetime_peak_rss_kib': resource.getrusage(resource.RUSAGE_SELF).ru_maxrss})))
        c.execute("INSERT INTO stages(run_id,stage,scope,result) VALUES(%s,'readiness','document',%s) ON CONFLICT DO NOTHING", (run['id'], Jsonb(ready)))
        c.execute("UPDATE runs SET status='completed',active_stage='complete',readiness=%s,finished_at=now() WHERE id=%s", (Jsonb(ready), run['id']))
        emit(c, run, 'run.completed', {'status': 'completed', 'readiness': ready})
    notify(r, run)
    return True


def dispatch(c, r):
    with c.transaction():
        rows = c.execute("SELECT o.run_id FROM dispatch_outbox o JOIN runs r ON r.id=o.run_id WHERE r.status IN ('queued','running') AND (o.last_sent_at IS NULL OR o.last_sent_at<now()-interval '60 seconds') ORDER BY r.created_at FOR UPDATE OF o SKIP LOCKED LIMIT 20").fetchall()
        for row in rows:
            r.xadd(STREAM, {'run_id': str(row['run_id'])})
            c.execute('UPDATE dispatch_outbox SET delivered_at=COALESCE(delivered_at,now()),last_sent_at=now() WHERE run_id=%s', (row['run_id'],))


def handle(c, r, s3, message_id, data):
    run_id = data.get('run_id')
    try:
        uuid.UUID(run_id)
    except (ValueError, TypeError):
        r.xack(STREAM, GROUP, message_id)
        r.xdel(STREAM, message_id)
        return
    locked = c.execute('SELECT pg_try_advisory_lock(hashtextextended(%s,0)) AS locked', (run_id,)).fetchone()['locked']
    if not locked:
        return  # The owning worker will complete; a later reclaim can acknowledge this delivery.
    try:
        run = c.execute('SELECT * FROM runs WHERE id=%s', (run_id,)).fetchone()
        if not run or run['status'] in ('completed', 'failed'):
            r.xack(STREAM, GROUP, message_id)
            r.xdel(STREAM, message_id)
            return
        try:
            completed = process(c, r, s3, run)
        except (psycopg.Error, redis.RedisError):
            raise  # Infrastructure interruptions remain unacked and resumable.
        except Exception as exc:
            logging.exception('Processing failed for run %s', run_id)
            with c.transaction():
                c.execute("UPDATE runs SET status='failed',active_stage='failed',error=%s,finished_at=now() WHERE id=%s", (f'Processing failed ({type(exc).__name__}). Inspect history and rerun.', run_id))
                emit(c, run, 'run.failed', {'status': 'failed', 'error_type': type(exc).__name__})
            notify(r, run)
            completed = True
        if completed:
            r.xack(STREAM, GROUP, message_id)
            r.xdel(STREAM, message_id)
    finally:
        c.execute('SELECT pg_advisory_unlock(hashtextextended(%s,0))', (run_id,))


def main():
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    r = redis.Redis.from_url(os.environ['REDIS_URL'], decode_responses=True, socket_timeout=10)
    s3 = boto3.client('s3', endpoint_url=f"{'https' if os.environ.get('S3_USE_SSL') == 'true' else 'http'}://{os.environ.get('S3_ENDPOINT', 'minio')}:{os.environ.get('S3_PORT', '9000')}",
                      aws_access_key_id=os.environ['MINIO_ROOT_USER'], aws_secret_access_key=os.environ['MINIO_ROOT_PASSWORD'])
    consumer = f'{socket.gethostname()}-{os.getpid()}'
    cursor = '0-0'
    while not STOP:
        try:
            with connect() as c:
                try:
                    r.xgroup_create(STREAM, GROUP, id='0', mkstream=True)
                except redis.ResponseError as exc:
                    if 'BUSYGROUP' not in str(exc):
                        raise
                while not STOP:
                    dispatch(c, r)
                    claimed = r.xautoclaim(STREAM, GROUP, consumer, 60000, cursor, count=1)
                    cursor = claimed[0]
                    messages = claimed[1]
                    if not messages:
                        new = r.xreadgroup(GROUP, consumer, {STREAM: '>'}, count=1, block=3000)
                        messages = new[0][1] if new else []
                    for message_id, data in messages:
                        handle(c, r, s3, message_id, data)
        except Exception:
            logging.exception('Worker connection interrupted; unfinished delivery remains recoverable')
            time.sleep(3)


if __name__ == '__main__':
    main()
