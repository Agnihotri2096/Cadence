// SPDX-License-Identifier: GPL-3.0-or-later
// Worker-only I/O. No network access or media decoding in the compositor.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Soup from 'gi://Soup?version=3.0';

export const now=()=>GLib.get_monotonic_time()/1e6;
export const digest=s=>GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256,s,-1).slice(0,32);
export const cache=GLib.build_filenamev([GLib.get_user_cache_dir(),'verseglide']);
export const text=bytes=>new TextDecoder().decode(bytes);
export const session=new Soup.Session({timeout:6,user_agent:'VerseglideGNOME/1.5 (Linux desktop lyrics)'});
export const flags=Gio.SubprocessFlags.STDOUT_PIPE|Gio.SubprocessFlags.STDERR_SILENCE;
export const children=new Set();
export function spawn(args) {
    const child=Gio.Subprocess.new(args,flags);
    children.add(child);
    child.wait_async(null,(p,r)=>{
        children.delete(p);
        try {p.wait_finish(r);} catch (_) {}
    });
    return child;
}
export function command(args,ms) {
    return new Promise((resolve,reject)=>{
        const child=spawn(args);
        let timeout=GLib.timeout_add(GLib.PRIORITY_DEFAULT,ms,()=>{
            timeout=0;
            child.force_exit();
            return GLib.SOURCE_REMOVE;
        });
        child.communicate_utf8_async(null,null,(p,r)=>{
            if(timeout) GLib.Source.remove(timeout);
            try {
                const [,out]=p.communicate_utf8_finish(r);
                if(!p.get_successful()) throw Error('Command failed');
                resolve(out.trim());
            } catch(e) {reject(e);}
        });
    });
}
export function read(stream,size,cancel=null) {
    return new Promise((resolve,reject)=>{
        stream.read_bytes_async(size,GLib.PRIORITY_DEFAULT,cancel,(s,r)=>{
            try {resolve(s.read_bytes_finish(r).get_data());} catch(e) {reject(e);}
        });
    });
}
export async function download(url,limit,cancel) {
    if(!url.startsWith('https://')) throw Error('HTTPS required');
    const msg=Soup.Message.new('GET',url);
    if(url.startsWith('https://lrclib.net/'))
        msg.get_request_headers().append('Lrclib-Client',session.user_agent);
    const stream=await new Promise((resolve,reject)=>{
        session.send_async(msg,GLib.PRIORITY_DEFAULT,cancel,(s,r)=>{
            try {resolve(s.send_finish(r));} catch(e) {reject(e);}
        });
    });
    try {
        if(msg.status_code!==200 || msg.get_uri().get_scheme()!=='https') throw Error('Request failed');
        const chunks=[];
        let size=0;
        while(true) {
            const part=await read(stream,65536,cancel);
            if(!part?.length) break;
            size+=part.length;
            if(size>limit) throw Error('Oversized response');
            chunks.push(part);
        }
        const bytes=new Uint8Array(size);
        let offset=0;
        for(const chunk of chunks) {bytes.set(chunk,offset);offset+=chunk.length;}
        return bytes;
    } finally {stream.close(null);}
}
export async function local(path,limit,days=Infinity) {
    const file=Gio.File.new_for_path(path);
    const info=file.query_info('standard::type,standard::size,time::modified',Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,null);
    if(info.get_file_type()!==Gio.FileType.REGULAR || info.get_size()>limit ||
       Date.now()/1000-info.get_modification_date_time().to_unix()>days*86400)
        throw Error('Invalid or expired file');
    return new Promise((resolve,reject)=>{
        file.load_bytes_async(null,(f,result)=>{
            try {resolve(f.load_bytes_finish(result)[0].get_data());} catch(e) {reject(e);}
        });
    });
}
export function save(path,data) {
    GLib.mkdir_with_parents(GLib.path_get_dirname(path),0o700);
    Gio.File.new_for_path(path).replace_contents(JSON.stringify(data),null,false,Gio.FileCreateFlags.PRIVATE,null);
}
