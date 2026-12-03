(() => {
  function b64uToBuf(b64u) {
    const pad = "=".repeat((4 - (b64u.length % 4)) % 4);
    const bin = atob(b64u.replaceAll("-", "+").replaceAll("_", "/") + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function bufToB64u(buf) {
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  }

  const regBtn = document.getElementById("register-passkey-btn");
  if (regBtn) {
    const setupToken = regBtn.dataset.setupToken || "";
    const statusEl = document.getElementById("passkey-status");
    const checkbox = document.getElementById("accept-disclosure");

    regBtn.addEventListener("click", async () => {
      if (checkbox && !checkbox.checked) {
        statusEl.textContent = "Please tick the disclosure box before continuing.";
        return;
      }
      if (!window.PublicKeyCredential) {
        statusEl.textContent = "This browser does not support passkeys. Please use a modern browser or phone.";
        return;
      }
      regBtn.disabled = true;
      statusEl.textContent = "Waiting for your device passkey…";
      try {
        const optRes = await fetch(`/setup/${encodeURIComponent(setupToken)}/passkey/options`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accept_disclosure: true }),
        });
        const optData = await optRes.json();
        if (!optRes.ok) throw new Error(optData.error || "Could not start passkey setup.");

        const pubKey = {
          ...optData.options,
          challenge: b64uToBuf(optData.options.challenge),
          user: { ...optData.options.user, id: b64uToBuf(optData.options.user.id) },
          excludeCredentials: (optData.options.excludeCredentials || []).map((c) => ({ ...c, id: b64uToBuf(c.id) })),
        };
        const cred = await navigator.credentials.create({ publicKey: pubKey });
        if (!cred) throw new Error("Passkey creation was cancelled.");

        const verifyRes = await fetch(`/setup/${encodeURIComponent(setupToken)}/passkey/verify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            challenge_id: optData.challenge_id,
            credential: {
              id: cred.id,
              rawId: bufToB64u(cred.rawId),
              type: cred.type,
              response: {
                clientDataJSON: bufToB64u(cred.response.clientDataJSON),
                attestationObject: bufToB64u(cred.response.attestationObject),
                transports: typeof cred.response.getTransports === "function" ? cred.response.getTransports() : [],
              },
              clientExtensionResults: cred.getClientExtensionResults(),
            },
          }),
        });
        const vData = await verifyRes.json();
        if (!verifyRes.ok) throw new Error(vData.error || "Passkey verification failed.");
        window.location.href = "/";
      } catch (err) {
        statusEl.textContent = err.message || "Could not register passkey. Please try again.";
        regBtn.disabled = false;
      }
    });
  }

  const signBtn = document.getElementById("signin-passkey-btn");
  if (signBtn) {
    const nextUrl = signBtn.dataset.next || "/";
    const statusEl = document.getElementById("signin-status");

    signBtn.addEventListener("click", async () => {
      if (!window.PublicKeyCredential) {
        statusEl.textContent = "This browser does not support passkeys.";
        return;
      }
      signBtn.disabled = true;
      statusEl.textContent = "Confirm with your passkey…";
      try {
        const optRes = await fetch("/signin/passkey/options", { method: "POST" });
        const optData = await optRes.json();
        if (!optRes.ok) throw new Error(optData.error || "Could not start sign-in.");

        const pubKey = {
          ...optData.options,
          challenge: b64uToBuf(optData.options.challenge),
          allowCredentials: (optData.options.allowCredentials || []).map((c) => ({ ...c, id: b64uToBuf(c.id) })),
        };
        const cred = await navigator.credentials.get({ publicKey: pubKey });
        if (!cred) throw new Error("Sign-in cancelled.");

        const verifyRes = await fetch("/signin/passkey/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            challenge_id: optData.challenge_id,
            credential: {
              id: cred.id,
              rawId: bufToB64u(cred.rawId),
              type: cred.type,
              response: {
                clientDataJSON: bufToB64u(cred.response.clientDataJSON),
                authenticatorData: bufToB64u(cred.response.authenticatorData),
                signature: bufToB64u(cred.response.signature),
                userHandle: cred.response.userHandle ? bufToB64u(cred.response.userHandle) : undefined,
              },
              clientExtensionResults: cred.getClientExtensionResults(),
            },
          }),
        });
        const vData = await verifyRes.json();
        if (!verifyRes.ok) throw new Error(vData.error || "Passkey sign-in failed.");
        window.location.href = nextUrl.startsWith("/") && !nextUrl.startsWith("//") ? nextUrl : "/";
      } catch (err) {
        statusEl.textContent = err.message || "Sign-in failed. Please try again.";
        signBtn.disabled = false;
      }
    });
  }
})();
