// ============================================================
// INFORME DE PROGRESO - cálculos compartidos (alumno y profe)
// ============================================================

export const SCORE_CAMPOS = [
    ["asistencia", "Asistencia"],
    ["alimentacion", "Alimentación"],
    ["hidratacion", "Hidratación"],
    ["descanso", "Descanso"],
    ["constancia", "Constancia"]
];

// las 6 fotos de cada control: [clave (id del documento en Firestore), título que se ve]
export const TIPOS_FOTO = [
    ["frente", "Frente"],
    ["posterior", "Posterior"],
    ["perfil1", "Perfil 1"],
    ["perfil2", "Perfil 2"],
    ["torso1", "Torso 1"],
    ["torso2", "Torso 2"]
];

export function escapeHtml(texto) {
    return String(texto ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

// acepta "70,5", "70.5", 70.5 -> 70.5; vacío o inválido -> null
export function numero(valor) {
    if (valor === null || valor === undefined || valor === "") return null;
    const n = typeof valor === "number" ? valor : parseFloat(String(valor).replace(",", "."));
    return Number.isFinite(n) ? n : null;
}

export function fmt(valor, decimales = 1) {
    const n = numero(valor);
    if (n === null) return "—";
    return n.toLocaleString("es-AR", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
}

// pliegues cutáneos del test antropométrico (en mm), en el orden de la planilla
export const PLIEGUES = [
    ["triceps", "Tríceps"],
    ["escapula", "Escápula"],
    ["suprailiaco", "Suprailíaco"],
    ["abdomen", "Abdomen"],
    ["muslo", "Muslo"],
    ["gemelo", "Gemelo"]
];

// fórmulas de la planilla del profe: (suma de los 6 pliegues) x coef + base, distintas por sexo
//   hombre: x 0,1051 + 2,58   |   mujer: x 0,1548 + 3,58
const FORMULA_GRASA = {
    hombre: { coef: 0.1051, base: 2.58 },
    mujer: { coef: 0.1548, base: 3.58 }
};

// devuelve null si falta el sexo o alguno de los 6 pliegues
export function calcGrasa(pliegues, sexo) {
    const f = FORMULA_GRASA[sexo];
    if (!f) return null;
    let suma = 0;
    for (const [clave] of PLIEGUES) {
        const n = numero(pliegues?.[clave]);
        if (n === null) return null;
        suma += n;
    }
    return Math.round((suma * f.coef + f.base) * 100) / 100;
}

const EXPLICACION_GRASA = {
    esencial: "Nivel mínimo necesario para el funcionamiento normal del organismo.",
    atletico: "Composición corporal típica de personas con alto nivel de entrenamiento.",
    fitness: "Buena composición corporal, con un nivel de grasa bajo y saludable.",
    saludable: "Rango considerado normal para la población general.",
    obesidad: "Nivel elevado de grasa corporal que puede aumentar el riesgo de problemas de salud."
};

// tabla de interpretación del % de grasa (planilla del profe), distinta para hombre y mujer
const TABLA_GRASA = {
    mujer: [
        { hasta: 14, clave: "esencial", nivel: "Grasa esencial", rango: "10 – 13 %" },
        { hasta: 21, clave: "atletico", nivel: "Atlético", rango: "14 – 20 %" },
        { hasta: 25, clave: "fitness", nivel: "Fitness", rango: "21 – 24 %" },
        { hasta: 32, clave: "saludable", nivel: "Saludable", rango: "25 – 31 %" },
        { hasta: Infinity, clave: "obesidad", nivel: "Obesidad", rango: "32 % o más" }
    ],
    hombre: [
        { hasta: 6, clave: "esencial", nivel: "Grasa esencial", rango: "2 – 5 %" },
        { hasta: 14, clave: "atletico", nivel: "Atlético", rango: "6 – 13 %" },
        { hasta: 18, clave: "fitness", nivel: "Fitness", rango: "14 – 17 %" },
        { hasta: 25, clave: "saludable", nivel: "Saludable", rango: "18 – 24 %" },
        { hasta: Infinity, clave: "obesidad", nivel: "Obesidad", rango: "25 % o más" }
    ]
};

// devuelve null si falta el dato; { faltaSexo: true } si hay % pero no sexo
export function interpretarGrasa(sexo, grasa) {
    const g = numero(grasa);
    if (g === null) return null;
    const tabla = TABLA_GRASA[sexo];
    if (!tabla) return { faltaSexo: true };
    const fila = tabla.find((f) => g < f.hasta);
    return { nivel: fila.nivel, rango: fila.rango, clave: fila.clave, texto: EXPLICACION_GRASA[fila.clave] };
}

// diferencia actual - anterior. null si falta alguno de los dos
export function cambio(actual, anterior, decimales = 1) {
    const a = numero(actual);
    const b = numero(anterior);
    if (a === null || b === null) return null;
    const factor = Math.pow(10, decimales);
    const diff = Math.round((a - b) * factor) / factor;
    const direccion = diff > 0 ? "up" : diff < 0 ? "down" : "igual";
    const absoluto = Math.abs(diff).toLocaleString("es-AR", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
    const texto = (diff > 0 ? "+" : diff < 0 ? "-" : "") + absoluto;
    return { diff, direccion, texto };
}

// suma las 5 áreas (cada una de 0 a 10); null si no cargaron ninguna
export function puntajeTotal(score) {
    let total = 0;
    let cargados = 0;
    SCORE_CAMPOS.forEach(([clave]) => {
        const n = numero(score?.[clave]);
        if (n !== null) {
            total += Math.min(10, Math.max(0, n));
            cargados++;
        }
    });
    return cargados ? total : null;
}

// "2026-12-02" -> "2027-01-02" (si el mes siguiente no tiene ese día, usa el último)
export function sumarUnMes(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    if (!m) return "";
    const anio = +m[1];
    const mes = +m[2] - 1;
    const dia = +m[3];
    const ultimoDia = new Date(anio, mes + 2, 0).getDate();
    const f = new Date(anio, mes + 1, Math.min(dia, ultimoDia));
    const dd = String(f.getDate()).padStart(2, "0");
    const mm = String(f.getMonth() + 1).padStart(2, "0");
    return `${f.getFullYear()}-${mm}-${dd}`;
}

// "2026-12-02" -> "02 / 12 / 2026"
export function fechaLarga(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    return m ? `${m[3]} / ${m[2]} / ${m[1]}` : "";
}

export function hoyISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function idControl(numeroControl) {
    return String(numeroControl).padStart(3, "0");
}
