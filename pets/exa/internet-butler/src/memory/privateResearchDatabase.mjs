/** Existing Butler owner-private research DB admission, shared by durable task and reviewed-note owner. */
import {DatabaseSync} from "node:sqlite";
import {constants,openSync,closeSync,fstatSync,lstatSync,realpathSync} from "node:fs";
import {dirname,isAbsolute,resolve} from "node:path";
export function privateDatabase(path){
 if(typeof path!=="string"||!isAbsolute(path)||path!==resolve(path))throw Error("absolute private task database path required");
 const dir=dirname(path), d=lstatSync(dir);
 if(!d.isDirectory()||d.isSymbolicLink()||realpathSync(dir)!==dir||(d.mode&0o077)!==0||d.uid!==process.getuid())throw Error("task database requires an existing owner-only real directory");
 const fd=openSync(path,constants.O_CREAT|constants.O_RDWR|constants.O_NOFOLLOW,0o600);
 try{
  const f=fstatSync(fd);
  if(!f.isFile()||f.nlink!==1||(f.mode&0o077)!==0||f.uid!==process.getuid())throw Error("task database must be an owner-only regular file");
 }finally{closeSync(fd);}
 const db=new DatabaseSync(path);
 db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON;");
 db.exec("CREATE TABLE IF NOT EXISTS research_jobs(id TEXT PRIMARY KEY, request_key TEXT NOT NULL UNIQUE, spec_hash TEXT NOT NULL, rev INTEGER NOT NULL, state TEXT NOT NULL, due INTEGER, lease INTEGER, updated INTEGER NOT NULL, data TEXT NOT NULL); CREATE INDEX IF NOT EXISTS research_jobs_due ON research_jobs(state,due);");
 db.exec("CREATE TABLE IF NOT EXISTS research_observations(task_id TEXT NOT NULL REFERENCES research_jobs(id), sequence INTEGER NOT NULL, digest TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(task_id,sequence), UNIQUE(task_id,digest));");
 return db;
}
