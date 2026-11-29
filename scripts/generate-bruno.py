"""Generate the versioned, single application collection from the public route inventory."""
from pathlib import Path
import json
ROOT = Path(__file__).resolve().parents[1] / 'bruno'
(ROOT/'bruno.json').write_text(json.dumps({'version':'1','name':'Invoice workspace','type':'collection','ignore':['node_modules','.git','fixtures']}, indent=2)+'\n')
(ROOT/'environments').mkdir(exist_ok=True)
for name, url in [('local','http://localhost:3000'), ('vps','https://invoices.example.com')]:
    (ROOT/'environments'/f'{name}.bru').write_text('vars {\n  base_url: '+url+'\n  email:\n  password:\n  other_email:\n  other_password:\n}\n')


def request(folder, name, seq, method, path, body=None, save=None, status=200, test=None, multipart=False):
    directory=ROOT/folder
    directory.mkdir(exist_ok=True)
    lines=[f'meta {{\n  name: {name}\n  type: http\n  seq: {seq}\n}}',f'{method.lower()} {{\n  url: {{{{base_url}}}}/api/{path}\n  body: '+('multipartForm' if multipart else 'json' if body is not None else 'none')+'\n  auth: none\n}']
    if body is not None:
        serialized_body = body if isinstance(body,str) else json.dumps(body,separators=(',',':'))
        # Bruno's JSON body parser expects a single-line body; multiline JSON
        # can be mistaken for the end of the enclosing request block.
        lines.append(('body:multipart-form' if multipart else 'body:json')+' {\n'+serialized_body+'\n}')
    if save:
        lines.append('script:post-response {\n'+save+'\n}')
    lines.append('tests {\n  test("Expected status", function () { expect(res.getStatus()).to.equal('+str(status)+'); });\n'+(test or '')+'\n}')
    (directory/f'{seq:02d}-{name.lower().replace(" ","-")}.bru').write_text('\n\n'.join(lines)+'\n')

request('auth-profile','Sign in',1,'POST','auth/sign-in',{'email':'{{email}}','password':'{{password}}'},save="  bru.setVar('user_id', res.getBody().id);")
request('auth-profile','Current session',2,'GET','auth/session',test='  test("Session owns identity", () => expect(res.getBody().id).to.equal(bru.getVar("user_id")));')
request('auth-profile','Read profile',3,'GET','profile')
request('auth-profile','Update profile',4,'PATCH','profile',{'name':'Demo reviewer','company':'Example Supplies'})
request('folders','Create folder',1,'POST','folders',{'name':'Invoices'},save="  bru.setVar('folder_id', res.getBody().id);",status=201)
request('folders','List folders',2,'GET','folders')
request('folders','Rename folder',3,'PATCH','folders/{{folder_id}}',{'name':'Reviewed invoices'})
request('folders','Create child',4,'POST','folders',{'name':'November','parent_id':'{{folder_id}}'},save="  bru.setVar('child_folder_id', res.getBody().id);",status=201)
request('folders','Reject descendant move',5,'PATCH','folders/{{folder_id}}',{'parent_id':'{{child_folder_id}}'},status=409)
request('folders','Move folder',6,'PATCH','folders/{{child_folder_id}}',{'parent_id':None})
request('documents','Upload invoice',1,'POST','documents/upload','  files: @file(./fixtures/native-invoice.pdf)\n  folder_id: {{folder_id}}',save="  const d=res.getBody(); bru.setVar('document_id',d.id); bru.setVar('page_id',d.pages[0].id); bru.setVar('file_id',d.pages[0].file_id);",status=201,multipart=True)
request('documents','List documents',2,'GET','documents?all=true')
request('documents','Inspect document',3,'GET','documents/{{document_id}}')
request('documents','Rename document',4,'PATCH','documents/{{document_id}}',{'name':'Demo invoice INV-1001.pdf'})
request('documents','Move document',5,'PATCH','documents/{{document_id}}',{'folder_id':'{{child_folder_id}}'})
request('documents','Retrieve original',6,'GET','documents/{{document_id}}/files/{{file_id}}')
request('documents','Confirm page order',7,'PUT','documents/{{document_id}}/order',{'page_ids':['{{page_id}}']})
request('runs','Start processing',1,'POST','documents/{{document_id}}/runs',save="  bru.setVar('run_id',res.getBody().id);",status=201)
request('runs','List runs',2,'GET','runs')
request('runs','List document runs',3,'GET','documents/{{document_id}}/runs')
# Poll the same real run without manufacturing completion. Fail if a worker never finishes.
request('runs','Wait for inspection',4,'GET','runs/{{run_id}}',save="""  const state=res.getBody().status;
  if(state==='queued'||state==='running') {
    const attempts=Number(bru.getVar('poll_attempts')||0)+1;
    bru.setVar('poll_attempts',attempts);
    if(attempts>=90) throw new Error('Worker did not complete within 180 seconds');
    await new Promise(resolve=>setTimeout(resolve,2000));
    bru.runner.setNextRequest('Wait for inspection');
  } else {
    bru.setVar('poll_attempts',0);
    if(state!=='completed') throw new Error('Run failed: '+JSON.stringify(res.getBody()));
  }""")
request('runs','Stage results',5,'GET','runs/{{run_id}}/stages')
request('runs','Page findings',6,'GET','runs/{{run_id}}/pages',test='  test("Native text has evidence",()=>expect(res.getBody()[0].text).to.include("INV-1001"));')
request('runs','Readiness',7,'GET','runs/{{run_id}}/readiness',test='  test("No payment approval",()=>expect(res.getBody().payment_approval).to.equal(false));')
request('runs','Retrieve preview',8,'GET','documents/{{document_id}}/pages/{{page_id}}/preview')
request('fields-search','Read fields',1,'GET','documents/{{document_id}}/fields',save="  bru.setVar('field_id', res.getBody().find(f=>f.name==='invoice_number').id);")
request('fields-search','Field evidence',2,'GET','documents/{{document_id}}/fields/{{field_id}}/evidence')
request('fields-search','Correct invoice number',3,'POST','documents/{{document_id}}/fields/{{field_id}}/corrections',{'value':'INV-1001-CONFIRMED','reason':'Reviewed original source'},status=201)
request('fields-search','Search current revision',4,'GET','documents/{{document_id}}/search?q=INV-1001-CONFIRMED&field=invoice_number',test='  test("Correction searchable, machine preserved",()=>{const f=res.getBody().fields[0];expect(f.value).to.equal("INV-1001-CONFIRMED");expect(f.machine_value).to.equal("INV-1001");expect(f.page_id).to.equal(bru.getVar("page_id"));});')
request('events','Open committed events',1,'GET','events?once=true&after=0',save="  const ids=[...String(res.getBody()).matchAll(/^id: (\\d+)$/gm)]; if(ids.length)bru.setVar('last_event_id',ids.at(-1)[1]);")
request('events','Reconnect after saved event',2,'GET','events?once=true&after={{last_event_id}}')
request('health','Availability',1,'GET','health')
request('health','Dependencies',2,'GET','health/ready')
request('workspace','Dashboard and library overview',1,'GET','workspace',test='  test("Private counts and documents",()=>{expect(res.getBody().stats.documents).to.be.at.least(1);expect(res.getBody().documents.every(d=>d.user_id===bru.getVar("user_id"))).to.equal(true);});')
request('chat','Create conversation',1,'POST','chats',{'document_ids':['{{document_id}}']},save="  bru.setVar('conversation_id',res.getBody().id);",status=201)
request('chat','Ask document evidence',2,'POST','chats/{{conversation_id}}/messages',{'content':'Find INV-1001-CONFIRMED'},status=201,test='  test("Answer has current evidence",()=>{expect(res.getBody().citations.some(c=>c.value==="INV-1001-CONFIRMED")).to.equal(true);});')
request('chat','List private conversations',3,'GET','chats')
request('chat','Read conversation history',4,'GET','chats/{{conversation_id}}',test='  test("Paired messages saved",()=>expect(res.getBody().messages.length).to.equal(2));')
request('mcp','Initialize document tools',1,'POST','mcp',{'jsonrpc':'2.0','id':1,'method':'initialize','params':{'protocolVersion':'2025-03-26','capabilities':{},'clientInfo':{'name':'bruno','version':'1'}}})
request('mcp','Discover read only tools',2,'POST','mcp',{'jsonrpc':'2.0','id':2,'method':'tools/list'},test='  test("Tools are read only",()=>expect(res.getBody().result.tools.every(t=>t.annotations.readOnlyHint)).to.equal(true));')
request('mcp','Read owned document evidence',3,'POST','mcp',{'jsonrpc':'2.0','id':3,'method':'tools/call','params':{'name':'document_evidence','arguments':{'document_id':'{{document_id}}'}}},test='  test("Tool succeeded",()=>expect(res.getBody().result.isError).to.equal(false));')
request('mcp','No separate MCP event stream',4,'GET','mcp',status=405)
request('finish','Rerun processing',1,'POST','runs/{{run_id}}/rerun',status=201,save="  bru.setVar('rerun_id',res.getBody().id);")
request('finish','Sign out',2,'POST','auth/sign-out')
request('finish','Reject signed out session',3,'GET','auth/session',status=401)
# Folder ordering defines the executable happy path across the one collection.
for seq, folder in enumerate(['auth-profile','folders','documents','runs','fields-search','workspace','chat','mcp','events','health','finish'],1):
    (ROOT/folder/'folder.bru').write_text(f'meta {{\n  name: {folder}\n  seq: {seq}\n}}\n')
