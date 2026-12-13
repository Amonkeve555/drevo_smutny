import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { NextRequest } from "next/server";
import { cloudEnabled } from "@/server/supabase/config";
import { readCloudWorkspace } from "@/server/supabase/workspace";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const tabs: Record<string, number> = {
  inbox: 1,
  orders: 2,
  stock: 3,
  purchases: 4,
  deliveries: 5,
  suppliers: 6,
  settings: 8,
  quotation: 9,
  case: 10,
};
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const view = params.get("view") ?? "";
  const tab = Object.hasOwn(tabs, view) ? tabs[view] : 1;
  const candidate = Number(params.get("index") ?? 0);
  const index =
    Number.isSafeInteger(candidate) && candidate >= 0 ? candidate : 0;
  if (tab === 2) {
    const rawIndex = params.get("index");
    const legacyIndex =
      rawIndex !== null &&
      /^\d+$/.test(rawIndex) &&
      Number.isSafeInteger(Number(rawIndex))
        ? String(Number(rawIndex))
        : "invalid";
    const target = new URL(
      `/orders${params.has("index") ? `?legacyIndex=${legacyIndex}` : ""}`,
      request.url,
    );
    target.host = request.headers.get("host") ?? target.host;
    return Response.redirect(target, 307);
  }
  if (tab === 6 || tab === 8) {
    const target = new URL(
      tab === 6 ? "/settings/suppliers" : "/settings",
      request.url,
    );
    target.host = request.headers.get("host") ?? target.host;
    return Response.redirect(target, 307);
  }
  if (tab === 5) {
    const target = new URL("/deliveries", request.url);
    target.host = request.headers.get("host") ?? target.host;
    return Response.redirect(target, 307);
  }
  if (tab === 4) {
    const target = new URL("/purchases", request.url);
    target.host = request.headers.get("host") ?? target.host;
    return Response.redirect(target, 307);
  }
  if (tab === 3) {
    const target = new URL("/inventory", request.url);
    target.host = request.headers.get("host") ?? target.host;
    return Response.redirect(target, 307);
  }
  if (tab === 1) {
    const inbox = new URL(`/inbox?legacyIndex=${index}`, request.url);
    inbox.host = request.headers.get("host") ?? inbox.host;
    return Response.redirect(inbox, 307);
  }
  if (tab === 9 || tab === 10) {
    const target = new URL(
      `/cases?legacyIndex=${index}${tab === 9 || params.get("section") === "calculation" ? "&section=calculation" : ""}`,
      request.url,
    );
    target.host = request.headers.get("host") ?? target.host;
    return Response.redirect(target, 307);
  }
  const cloud = cloudEnabled() ? await readCloudWorkspace() : null;
  if (cloud && !cloud.data)
    return new Response("Ukázková data nelze načíst. Obnovte stránku.", {
      status: cloud.status,
      headers: { "Cache-Control": "private, no-store" },
    });
  const original = await readFile(join(process.cwd(), "index.html"), "utf8");
  // The source file stays byte-for-byte unchanged. Only the served demo response
  // gets a separate sandbox key, deep-link selection, and React overview return.
  const bootstrap = `<script>
    const navigate = async (target) => {
      if(window.businessHubCloudFlush && !await window.businessHubCloudFlush()) return;
      location.assign(target);
    };
    tab=${tab}; selected=Math.min(${index},s.mails.length-1); qi=Math.min(${index},Math.max(0,s.quotes.length-1));
    providers[6] = ['AI asistent','OpenRouter / kompatibilní API'];
    caseSection = ${params.get("section") === "calculation" ? 2 : 0};
    render();
    document.addEventListener('input',function(e){
      if(e.target.id==='caseDraft' && s.quotes[qi]){
        const m=s.mails[s.quotes[qi].mail];if(m){m.sent=false;save();}
      }
    });
    document.addEventListener('click',function(e){
      const a=e.target.closest('[data-action]')?.dataset.action;
      if(a==='tab:6'||a==='tab:8'){
        e.preventDefault();e.stopImmediatePropagation();navigate(a==='tab:6'?'/settings/suppliers':'/settings');return;
      }
      if(a==='tab:5'){
        e.preventDefault();e.stopImmediatePropagation();navigate('/deliveries');return;
      }
      if(a==='tab:4'){
        e.preventDefault();e.stopImmediatePropagation();navigate('/purchases');return;
      }
      if(a==='tab:3'){
        e.preventDefault();e.stopImmediatePropagation();navigate('/inventory');return;
      }
      if(a==='tab:1'||a?.startsWith('mail:')){
        e.preventDefault();e.stopImmediatePropagation();
        navigate('/inbox'+(a.startsWith('mail:')?'?legacyIndex='+Number(a.split(':')[1]):''));return;
      }
      if(a?.startsWith('case:') || a?.startsWith('openquote:')){
        e.preventDefault();e.stopImmediatePropagation();
        const q=s.quotes[Number(a.split(':')[1])];
        if(q) navigate('/cases/'+encodeURIComponent(q.id)+(a.startsWith('openquote:')?'?section=calculation':''));
        return;
      }
      if(a==='tab:9'||a==='tab:10'){
        e.preventDefault();e.stopImmediatePropagation();navigate('/cases');return;
      }
      if(a==='integration:6'){
        e.preventDefault();e.stopImmediatePropagation();navigate('/settings/ai');return;
      }

      if(a==='tab:0'||a==='tab:11'||a?.startsWith('overviewStage:')){
        e.preventDefault();e.stopImmediatePropagation();
        navigate(a==='tab:0'?'/':'/?view=pipeline'+(a.startsWith('overviewStage:')?'&stage='+a.split(':')[1]:''));
      }
    },true);
    ${tab === 2 ? `requestAnimationFrame(()=>document.querySelector('[data-order="${index}"]')?.focus());` : ""}
  </script>`;
  let html = original
    .replaceAll("'businessHubV07'", "'businessHubV08Demo'")
    .replace("</body>", bootstrap + "</body>");
  if (cloud?.data) {
    const seed = JSON.stringify(cloud.data)
      .replaceAll("<", "\\u003c")
      .replaceAll(">", "\\u003e")
      .replaceAll("&", "\\u0026");
    html = html
      .replace(
        "<script>",
        `<script>window.__BH_CLOUD__=${seed};</script><script src="/cloud-bridge.js"></script><script>`,
      )
      .replace(
        "JSON.parse(localStorage.getItem('businessHubV08Demo'))",
        "structuredClone(window.__BH_CLOUD__.state)",
      )
      .replace(
        "const save=()=>{try{localStorage.setItem('businessHubV08Demo',JSON.stringify(s))}catch{}}",
        "const save=()=>window.businessHubCloudSave(s)",
      );
  }
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
