import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { NextRequest } from "next/server";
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
  if (tab === 1)
    return Response.redirect(
      new URL(`/inbox?legacyIndex=${index}`, request.url),
      307,
    );
  const original = await readFile(join(process.cwd(), "index.html"), "utf8");
  // The source file stays byte-for-byte unchanged. Only the served demo response
  // gets a separate sandbox key, deep-link selection, and React overview return.
  const bootstrap = `<script>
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
      if(a==='tab:1'||a?.startsWith('mail:')){
        e.preventDefault();e.stopImmediatePropagation();
        location.assign('/inbox'+(a.startsWith('mail:')?'?legacyIndex='+Number(a.split(':')[1]):''));return;
      }
      if(a==='integration:6'){
        e.preventDefault();e.stopImmediatePropagation();location.assign('/settings/ai');return;
      }

      if(a==='tab:0'||a==='tab:11'||a?.startsWith('overviewStage:')){
        e.preventDefault();e.stopImmediatePropagation();
        location.assign(a==='tab:0'?'/':'/?view=pipeline'+(a.startsWith('overviewStage:')?'&stage='+a.split(':')[1]:''));
      }
    },true);
    ${tab === 2 ? `requestAnimationFrame(()=>document.querySelector('[data-order="${index}"]')?.focus());` : ""}
  </script>`;
  const html = original
    .replaceAll("'businessHubV07'", "'businessHubV08Demo'")
    .replace("</body>", bootstrap + "</body>");
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
