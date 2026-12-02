import json
from pathlib import Path
import copy
import httpx
import pymupdf as fitz
import pytest
import yaml
from worker.engines import inspect_page, ocr_region, classify, extract_fields, readiness, parse_ocr
from worker.upload_inspect import inspect

ROOT = Path(__file__).resolve().parents[2]
CFG = yaml.safe_load((ROOT / 'config/pipeline.yaml').read_text())
CFG['ocr']['endpoint'] = 'https://ocr.invalid/ocr'
CFG['classification']['endpoint'] = 'https://jev.invalid/v1/chat/completions'
CFG['classification']['model'] = 'test-model'


class Provider:
    def __init__(self, responses):
        self.responses = iter(responses)
        self.calls = []

    def post(self, url, **kwargs):
        self.calls.append(kwargs)
        result = next(self.responses)
        if isinstance(result, Exception):
            raise result
        return httpx.Response(200, json=result, request=httpx.Request('POST', url))


def ocr_payload(text='Total: USD 100.00 and office chairs', confidence=.98):
    return {'result': {'ocrResults': [{'prunedResult': {'rec_texts': [text], 'rec_scores': [confidence], 'rec_boxes': [[0, 0, 100, 20]]}}]}}


@pytest.mark.parametrize('filename,expected', [('native-invoice.pdf', 'native'), ('scanned-invoice.pdf', 'scanned'), ('mixed-invoice.pdf', 'mixed')])
def test_actual_pdf_inspection(filename, expected):
    with fitz.open(ROOT / 'bruno/fixtures' / filename) as pdf:
        result = inspect_page(pdf[0], CFG)
        assert result['classification'] == expected
        assert bool(result['ocr_regions']) == (expected != 'native')
        if expected != 'scanned':
            assert 'INV-1001' in result['text']


def test_inspection_removes_nul_from_native_text_before_jsonb_storage():
    class Page:
        rect = fitz.Rect(0, 0, 612, 792)

        def get_text(self, _kind):
            return {'blocks': [{'type': 0, 'lines': [{'spans': [{'text': 'Invoice number: INV\x001001'}], 'bbox': [10, 20, 200, 40]}]}]}

        def get_image_info(self):
            return []

    result = inspect_page(Page(), CFG)
    assert '\x00' not in result['text']
    assert '\x00' not in json.dumps(result)


def test_ocr_removes_nul_from_provider_text():
    payload = ocr_payload('Invoice number: INV\x001001')
    regions = parse_ocr(payload, [0, 0, 612, 792], 1)
    assert regions[0]['text'] == 'Invoice number: INV1001'


def test_failed_ocr_skips_immediately_and_preserves_mixed_native_text():
    provider = Provider([httpx.ConnectError('offline')])
    with fitz.open(ROOT / 'bruno/fixtures/mixed-invoice.pdf') as pdf:
        native = inspect_page(pdf[0], CFG)
        result = ocr_region(pdf[0], native['ocr_regions'][0], CFG, provider)
        assert result['skipped']
        assert result['warnings'][0]['code'] == 'ocr_failed'
        assert len(provider.calls) == 1
        assert 'INV-1001' in native['text']


def test_successful_poor_ocr_retries_exactly_once():
    provider = Provider([ocr_payload('poor', .3), ocr_payload(confidence=.95)])
    with fitz.open(ROOT / 'bruno/fixtures/scanned-invoice.pdf') as pdf:
        result = ocr_region(pdf[0], list(pdf[0].rect), CFG, provider)
    assert len(provider.calls) == 2
    assert not result['skipped']
    assert result['warnings'] == []
    assert len(result['attempts']) == 2


def test_second_quality_reading_failure_keeps_first_evidence_and_skips():
    provider = Provider([ocr_payload('readable total 100.00', .4), httpx.ReadTimeout('timeout')])
    with fitz.open(ROOT / 'bruno/fixtures/scanned-invoice.pdf') as pdf:
        result = ocr_region(pdf[0], list(pdf[0].rect), CFG, provider)
    assert len(provider.calls) == 2 and result['skipped']
    assert result['regions'][0]['text'] == 'readable total 100.00'


def test_poor_twice_retains_best_reading_and_warning():
    provider = Provider([ocr_payload('first reading', .6), ocr_payload('worse', .2)])
    with fitz.open(ROOT / 'bruno/fixtures/scanned-invoice.pdf') as pdf:
        result = ocr_region(pdf[0], list(pdf[0].rect), CFG, provider)
    assert result['regions'][0]['text'] == 'first reading'
    assert result['warnings'][0]['code'] == 'poor_quality'
    assert len(provider.calls) == 2


def finding(filename='native-invoice.pdf'):
    with fitz.open(ROOT / 'bruno/fixtures' / filename) as pdf:
        result = inspect_page(pdf[0], CFG)
    return dict(page_id='page-1', skipped=False, warnings=[], **{k: v for k, v in result.items() if k != 'ocr_regions'})


def test_native_extraction_has_real_source_regions():
    f = finding()
    fields = extract_fields([f], {'fields': []}, CFG)
    assert len(fields) == 5
    assert next(x for x in fields if x['name'] == 'invoice_number')['machine_value'] == 'INV-1001'
    for field in fields:
        assert field['machine_value'] in field['region']['text']
        assert field['region']['bbox'][2] > field['region']['bbox'][0]


def test_conflicting_amounts_require_confirmation():
    fields = extract_fields([finding('ambiguous-invoice.pdf')], {'fields': []}, CFG)
    assert next(f for f in fields if f['name'] == 'total_amount')['confidence'] == .5


def test_readable_missing_invoice_number_is_partial():
    f = finding('missing-number.pdf')
    ready = readiness([f], {'status': 'complete', 'label': 'invoice', 'confidence': .99}, extract_fields([f], {}, CFG), CFG)
    assert ready['status'] == 'Partially ready'
    assert ready['missing_fields'] == ['invoice_number']


def test_empty_blocked_and_purchase_order_blocked():
    empty = {'page_id': 'p', 'text': '', 'skipped': True, 'warnings': [], 'regions': []}
    assert readiness([empty], {'status': 'pending'}, [], CFG)['status'] == 'Blocked'
    f = finding('purchase-order.pdf')
    assert readiness([f], {'status': 'complete', 'label': 'purchase_order', 'confidence': .99}, [], CFG)['status'] == 'Blocked'


def test_unavailable_jev_is_pending_and_preserves_extraction():
    f = finding()
    result = classify([f], CFG, Provider([httpx.ConnectError('offline')]))
    assert result['status'] == 'pending'
    fields = extract_fields([f], result, CFG)
    assert len(fields) == 5
    ready = readiness([f], result, fields, CFG)
    assert ready['status'] == 'Partially ready' and ready['payment_approval'] is False


def test_jev_rejects_hallucinated_and_out_of_range_evidence():
    raw = {'label': 'invoice', 'confidence': .99, 'fields': [
        {'name': 'invoice_number', 'value': 'HALLUCINATED', 'page_id': 'page-1', 'region_index': 0, 'confidence': .99},
        {'name': 'invoice_number', 'value': 'INVOICE', 'page_id': 'page-1', 'region_index': -1, 'confidence': .99},
        {'name': 'invoice_number', 'value': 'INV-1001', 'page_id': 'page-1', 'region_index': 2, 'confidence': .99}]}
    provider = Provider([{'choices': [{'message': {'content': json.dumps(raw)}}]}])
    result = classify([finding()], CFG, provider)
    assert len(result['fields']) == 1
    assert result['fields'][0]['machine_value'] == 'INV-1001'


def test_ocr_coordinates_map_back_to_original_page():
    regions = parse_ocr(ocr_payload(), [50, 100, 550, 400], 2)
    assert regions[0]['bbox'] == [50, 100, 100, 110]


def test_upload_validation_rejects_bad_pdf_and_limits(tmp_path):
    invalid = tmp_path / 'bad.pdf'
    invalid.write_bytes(b'%PDF-fake')
    with pytest.raises(Exception):
        inspect(str(invalid), 'application/pdf')
    with pytest.raises(ValueError):
        inspect(str(ROOT / 'bruno/fixtures/skipped-page.pdf'), 'application/pdf', max_pages=1)
    assert len(inspect(str(ROOT / 'bruno/fixtures/invoice-page.png'), 'image/png')) == 1


def test_skipped_second_page_stays_in_history_and_affects_readiness():
    native = finding()
    skipped = {'page_id': 'page-2', 'text': '', 'regions': [], 'warnings': [{'code': 'ocr_failed'}], 'skipped': True}
    ready = readiness([native, skipped], {'status': 'complete', 'label': 'invoice', 'confidence': .99}, extract_fields([native], {}, CFG), CFG)
    assert ready['status'] == 'Partially ready'
    assert ready['affected_pages'] == ['page-2']


def test_uncertain_purchase_order_classification_does_not_block_readable_invoice():
    f = finding()
    ready = readiness([f], {'status': 'complete', 'label': 'purchase_order', 'confidence': .4}, extract_fields([f], {}, CFG), CFG)
    assert ready['status'] == 'Partially ready'
