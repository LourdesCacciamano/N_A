// Crea (o actualiza) la cuenta del profe con permiso "admin" para el panel de informes.
// Uso:  node crearAdmin.js email@del.profe "UnaContraseñaLarga"
// Después el profe entra con ese email y contraseña en paginasLogin/informeAdmin.html

const path = require("path");
const { initializeApp, cert } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

const [email, password] = process.argv.slice(2);
if (!email || !password) {
    console.log('Uso: node crearAdmin.js email@del.profe "contraseña"');
    process.exit(1);
}
if (password.length < 8) {
    console.log("La contraseña tiene que tener al menos 8 caracteres.");
    process.exit(1);
}

initializeApp({ credential: cert(require(path.join(__dirname, "credenciales.json"))), projectId: "asesoramiento-na" });
const auth = getAuth();

(async () => {
    let usuario;
    try {
        usuario = await auth.getUserByEmail(email);
        await auth.updateUser(usuario.uid, { password });
        console.log("La cuenta ya existía: se actualizó la contraseña.");
    } catch (err) {
        if (err.code !== "auth/user-not-found") throw err;
        usuario = await auth.createUser({ email, password, emailVerified: true });
        console.log("Cuenta creada.");
    }
    await auth.setCustomUserClaims(usuario.uid, { admin: true });
    console.log(`Listo: ${email} ya puede editar informes (permiso admin).`);
    process.exit(0);
})().catch((err) => {
    console.error("No se pudo crear la cuenta:", err.message);
    process.exit(1);
});
