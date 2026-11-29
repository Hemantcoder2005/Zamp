import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
if(!existsSync('.env')){
 const secret=()=>randomBytes(24).toString('hex'),pg=secret(),redis=secret();
 let text=readFileSync('.env.example','utf8');
 const values={NETWORK_NAME:'invoice-workspace-dev',POSTGRES_PASSWORD:pg,REDIS_PASSWORD:redis,MINIO_ROOT_USER:'invoice-local',MINIO_ROOT_PASSWORD:secret(),DATABASE_URL:`postgresql://invoices:${pg}@postgres:5432/invoices`,REDIS_URL:`redis://:${redis}@redis:6379/0`,APP_ORIGIN:'http://localhost:3000',SESSION_SECURE:'false',DEMO_EMAIL:'demo@demo.com',DEMO_PASSWORD:'demo123'};
 for(const [k,v] of Object.entries(values))text=text.replace(new RegExp(`^${k}=.*$`,'m'),`${k}=${v}`);
 writeFileSync('.env',text,{mode:0o600});console.log('Created local .env with private infrastructure credentials.');
}
