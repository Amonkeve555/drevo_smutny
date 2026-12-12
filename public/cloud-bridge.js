/* Temporary served-prototype adapter. No browser storage or provider credentials. */
(() => {
  const initial = window.__BH_CLOUD__;
  let revision = initial.revision;
  let queued = JSON.stringify(initial.state);
  let pending = 0;
  let failed = false;
  let chain = Promise.resolve(true);
  const banner = document.createElement("div");
  banner.setAttribute("role", "status");
  banner.style.cssText = "position:fixed;bottom:12px;left:12px;right:12px;z-index:300;background:#202333;color:white;padding:12px 18px;border-radius:12px;font:14px system-ui;box-shadow:0 6px 24px #0003";
  document.body.append(banner);
  const status = () => {
    banner.textContent = failed
      ? "Změny nejsou potvrzené. Zkopírujte rozepsaný text a obnovte stránku. Další změny jsou pozastavené."
      : pending ? "Ukládání změn… Schválení jsou pouze simulovaná." : "Uloženo v soukromé ukázkové firmě · pouze fiktivní data";
  };
  status();
  window.businessHubCloudSave = (state) => {
    const body = JSON.stringify(state);
    if (failed || body === queued) return;
    queued = body;
    pending++;
    status();
    chain = chain.then(async () => {
      if (failed) return false;
      try {
        const response = await fetch("/api/workspace", {
          method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ revision, state: JSON.parse(body) }),
        });
        if (!response.ok) throw new Error("Save not confirmed");
        const saved = await response.json();
        if (saved.revision !== revision + 1) throw new Error("Invalid revision");
        revision = saved.revision;
        return true;
      } catch {
        failed = true;
        document.querySelector("#notice").textContent = "Uložení se nepodařilo potvrdit; žádná externí akce neproběhla.";
        return false;
      } finally { pending--; status(); }
    });
  };
  window.businessHubCloudFlush = async () => { await chain; return !failed && pending === 0; };
  const accountForm = document.createElement("form");
  accountForm.action = "/api/auth";
  accountForm.method = "post";
  accountForm.className = "prototype-account";
  accountForm.style.margin = "0";
  accountForm.innerHTML = '<input type="hidden" name="action" value="logout"><button type="submit" style="min-height:44px;white-space:nowrap">Odhlásit se</button>';
  document.querySelector(".top-actions").append(accountForm);
  accountForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!await window.businessHubCloudFlush() && !confirm("Změny nejsou potvrzené. Odhlásit se bez uložení?")) return;
    failed = false;
    pending = 0;
    accountForm.submit();
  });
  window.addEventListener("beforeunload", (event) => {
    if (pending || failed) { event.preventDefault(); event.returnValue = ""; }
  });
  document.addEventListener("click", (event) => {
    if (failed && event.target.closest("button") && !event.target.closest(".prototype-account")) {
      event.preventDefault(); event.stopImmediatePropagation(); status();
    }
  }, true);
})();
