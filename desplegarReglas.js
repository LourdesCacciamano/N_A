// Publica las reglas de Firestore de firestore.rules (reemplaza las actuales).
// Uso:  node desplegarReglas.js
// Firebase compila las reglas al crearlas: si hay un error de sintaxis falla acá
// y las reglas que están activas no se tocan.

const fs = require("fs");
const path = require("path");
const { google } = require("googleapis");

const PROYECTO = "asesoramiento-na";
const contenido = fs.readFileSync(path.join(__dirname, "firestore.rules"), "utf8");

(async () => {
    const auth = new google.auth.GoogleAuth({
        keyFile: path.join(__dirname, "credenciales.json"),
        scopes: ["https://www.googleapis.com/auth/cloud-platform", "https://www.googleapis.com/auth/firebase"]
    });
    const client = await auth.getClient();

    const nuevo = await client.request({
        url: `https://firebaserules.googleapis.com/v1/projects/${PROYECTO}/rulesets`,
        method: "POST",
        data: { source: { files: [{ name: "firestore.rules", content: contenido }] } }
    });
    const rulesetName = nuevo.data.name;
    console.log("Reglas compiladas bien:", rulesetName);

    const release = `projects/${PROYECTO}/releases/cloud.firestore`;
    await client.request({
        url: `https://firebaserules.googleapis.com/v1/${release}`,
        method: "PATCH",
        data: { release: { name: release, rulesetName } }
    });
    console.log("Reglas publicadas. Ya están activas.");
})().catch((err) => {
    console.error("Error:", err.response?.data?.error?.message || err.message);
    process.exit(1);
});
