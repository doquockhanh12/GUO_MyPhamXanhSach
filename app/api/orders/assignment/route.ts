// Internal, server-to-server only. Never use the storefront's catalog token for CRM.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const site = 'https://edu-uit-crm-guo-ec213.odoo.com';
const response = (payload: object, status: number) => Response.json(payload, {
  status, headers: {'Cache-Control':'private, no-store', Vary:'Authorization'},
});

export async function GET(request: Request) {
  const bearer = request.headers.get('authorization') ?? '';
  if (!/^Bearer [A-Za-z0-9._~-]{24,256}$/i.test(bearer)) return response({error:'UNAUTHORIZED'},401);
  const params = new URL(request.url).searchParams;
  const ref = params.get('reference') || '';
  const short = /^S[0-9]{5,15}$/.test(ref);
  if ((!short && !/^GUO-[A-F0-9]{16}$/.test(ref)) || params.getAll('reference').length !== 1) {
    return response({error:'INVALID_REFERENCE'},400);
  }
  if (process.env.ODOO_URL?.replace(/\/$/,'')!==site) return response({error:'UNAVAILABLE'},503);
  const signal = AbortSignal.timeout(8000);
  async function rpc(method: string, body: object) {
    const res = await fetch(site+'/json/2/'+method,{
      method:'POST', redirect:'error', cache:'no-store', signal,
      headers:{'Content-Type':'application/json', Authorization:bearer, 'X-Odoo-Database':'edu-uit-crm-guo-ec213'},
      body:JSON.stringify(body),
    });
    if (!res.ok) throw new Error([401,403].includes(res.status) ? 'AUTH' : 'ODOO');
    return res.json();
  }
  try {
    const {uid} = await rpc('res.users/context_get',{});
    if (!Number.isSafeInteger(uid) || uid<1) return response({error:'UNAUTHORIZED'},401);
    const sales = await rpc('res.users/has_group',{ids:[uid],group_ext_id:'sales_team.group_sale_salesman'});
    if (sales!==true) return response({error:'FORBIDDEN'},403);
    const rows = await rpc('sale.order/search_read',{
      domain:short ? [['name','=',ref],['x_guo_web_ref','=like','GUO-%']] : [['x_guo_web_ref','=',ref]],
      fields:['name','user_id','x_guo_dispatched_id','state','x_guo_web_ref'],limit:2,
    });
    if (!Array.isArray(rows)) throw new Error('ODOO');
    if (rows.length===0) return response({error:'NOT_FOUND'},404);
    if (rows.length!==1 || (short ? rows[0].name!==ref || !/^GUO-[A-F0-9]{16}$/.test(rows[0].x_guo_web_ref) : rows[0].x_guo_web_ref!==ref)) return response({error:'AMBIGUOUS'},409);
    // Draft orders initially belong to the sales manager. Only a dispatch
    // performed by the GUO action makes a salesperson the actual recipient.
    const {user_id: owner,x_guo_dispatched_id: staff,name,state}=rows[0];
    if (staff!==false && (!Array.isArray(staff) || !Number.isSafeInteger(staff[0]) || staff[0]<1 || typeof staff[1]!=='string')) throw new Error('ODOO');
    const aligned=staff!==false && Array.isArray(owner) && owner[0]===staff[0];
    if (!aligned || staff[0]!==uid) {
      const manager = await rpc('res.users/has_group',{ids:[uid],group_ext_id:'sales_team.group_sale_manager'});
      if (manager!==true) return response({error:'NOT_FOUND'},404);
    }
    if (staff!==false && !aligned) return response({error:'ASSIGNMENT_MISMATCH'},409);
    return response({reference:ref,quotation:name,state,assignedTo:staff ? {id:staff[0],name:staff[1]}:null},200);
  } catch (err) {
    if (err instanceof Error && err.message==='AUTH') return response({error:'UNAUTHORIZED'},401);
    return response({error:'UNAVAILABLE'},503);
  }
}
