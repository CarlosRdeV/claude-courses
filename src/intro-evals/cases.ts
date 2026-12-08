import { z } from "zod";

export const ReportSchema = z.object({
  project_id: z.string(),
  schedule_status: z.enum(["en_tiempo", "en_riesgo", "retrasado"]),
  main_risk: z.string().nullable(),
});

export type Extraction = z.infer<typeof ReportSchema>;
export type CaseType = "tipico" | "multiproyecto" | "sin_riesgo";

export interface EvalCase {
  id: string;
  type: CaseType;
  report: string;
  expected: Extraction;
}

type Status = Extraction["schedule_status"];

const make = (
  id: string,
  type: CaseType,
  project_id: string,
  schedule_status: Status,
  main_risk: string | null,
  report: string,
): EvalCase => ({ id, type, report, expected: { project_id, schedule_status, main_risk } });

// Fictional data. Same mix as the course (60% / 20% / 20%), 20 cases instead of 50.
export const CASES: EvalCase[] = [
  make("t01", "tipico", "PRJ-1042", "en_tiempo", "El proveedor de acero podría subir los precios en enero",
    `Informe semanal. Proyecto PRJ-1042, Puente Norte.
Avance: se terminó la cimentación el día previsto. Días de retraso: 0. La fecha de entrega no está amenazada.
Riesgo principal: El proveedor de acero podría subir los precios en enero.
Próximos pasos: montar las vigas.`),
  make("t02", "tipico", "PRJ-2210", "retrasado", "La grúa principal sigue averiada y no hay repuesto disponible",
    `PRJ-2210 / Torre Alameda
El equipo acumula 6 días de retraso frente al plan.
Riesgo principal: La grúa principal sigue averiada y no hay repuesto disponible.
Presupuesto: sin desviaciones.`),
  make("t03", "tipico", "HID-0087", "en_riesgo", "El permiso ambiental podría no llegar antes del inicio de la excavación",
    `Planta de agua, código HID-0087.
Todos los hitos se han cumplido y hay 0 días de retraso. Sin embargo, la fecha de entrega está amenazada por un trámite pendiente.
Riesgo principal: El permiso ambiental podría no llegar antes del inicio de la excavación.`),
  make("t04", "tipico", "VIA-3305", "retrasado", "Las lluvias pueden impedir el asfaltado del tramo sur",
    `Resumen de obra VIA-3305 (antes VIA-3301, código dado de baja).
La semana pasada íbamos al día, pero hoy hay 2 días de retraso.
Riesgo principal: Las lluvias pueden impedir el asfaltado del tramo sur.
El comité se reúne el martes.`),
  make("t05", "tipico", "EDU-0150", "en_tiempo", "Puede faltar personal de pintura durante las vacaciones",
    `Escuela Central. Contrato C-7781. ID del proyecto: EDU-0150.
Los 3 días de retraso de octubre ya se recuperaron: hoy hay 0 días de retraso y la entrega no está amenazada.
Riesgo principal: Puede faltar personal de pintura durante las vacaciones.`),
  make("t06", "tipico", "SAL-4418", "en_riesgo", "El fabricante no ha confirmado la entrega de los equipos de ventilación",
    `Hospital Este (SAL-4418)
Cronograma: 0 días de retraso hasta hoy. La fecha final está amenazada si no llegan los equipos.
Riesgo principal: El fabricante no ha confirmado la entrega de los equipos de ventilación.
Costos: 2% por debajo de lo previsto.`),
  make("t07", "tipico", "ENE-0926", "retrasado", "El terreno inestable puede obligar a rediseñar los anclajes",
    `Parque solar. Proyecto ENE-0926; orden de compra OC-5512.
La instalación lleva 11 días de retraso. El cliente está satisfecho con la calidad.
Riesgo principal: El terreno inestable puede obligar a rediseñar los anclajes.`),
  make("t08", "tipico", "PRJ-1189", "en_tiempo", "Un cambio de normativa podría exigir más inspecciones eléctricas",
    `Reporte PRJ-1189. Remodelación de oficinas.
Trabajo terminado: tabiques y techos. Vamos según el plan, con 0 días de retraso y sin amenazas a la fecha de entrega.
Riesgo principal: Un cambio de normativa podría exigir más inspecciones eléctricas.`),
  make("t09", "tipico", "LOG-7003", "en_riesgo", "La huelga de transporte puede dejar la obra sin cemento",
    `Centro logístico LOG-7003
Se cumplió cada hito y el retraso actual es de 0 días. La huelga anunciada amenaza la fecha de entrega.
Riesgo principal: La huelga de transporte puede dejar la obra sin cemento.
Seguridad: cero accidentes.`),
  make("t10", "tipico", "AER-0561", "retrasado", "La inspección de la pista podría rechazar la capa de drenaje",
    `Aeropuerto regional, proyecto AER-0561. Se relaciona con AER-0560, que ya está cerrado y no forma parte de este informe.
Retraso actual: 1 día. El equipo lo considera menor.
Riesgo principal: La inspección de la pista podría rechazar la capa de drenaje.`),
  make("t11", "tipico", "MET-2874", "en_tiempo", "El ruido nocturno puede generar quejas de los vecinos",
    `Estación de metro MET-2874
Avance del 64%, igual al planificado. Días de retraso: 0. No hay amenazas a la fecha de entrega.
Riesgo principal: El ruido nocturno puede generar quejas de los vecinos.
Nota: las quejas no afectarían el cronograma.`),
  make("t12", "tipico", "POR-6120", "en_riesgo", "Los buzos certificados podrían no estar disponibles en diciembre",
    `Muelle 4. ID: POR-6120. Versión del informe: R-03.
Sin retraso a la fecha (0 días), pero la entrega está amenazada por la falta de especialistas.
Riesgo principal: Los buzos certificados podrían no estar disponibles en diciembre.`),

  make("m01", "multiproyecto", "PRJ-3102", "retrasado", "El contratista eléctrico puede abandonar la obra",
    `Informe conjunto de la zona norte.
PRJ-3101: 2 días de retraso. Riesgo principal: Puede faltar arena.
PRJ-3102: 9 días de retraso. Riesgo principal: El contratista eléctrico puede abandonar la obra.
PRJ-3103: 0 días de retraso, sin amenazas. Riesgo principal: Podrían subir los seguros.`),
  make("m02", "multiproyecto", "VIA-4401", "retrasado", "El talud norte puede deslizarse con las lluvias",
    `Carreteras, resumen mensual.
VIA-4400 tuvo 15 días de retraso en septiembre, pero los recuperó: hoy tiene 0 y no hay amenazas. Riesgo principal: Puede fallar la señalización.
VIA-4401 tiene hoy 4 días de retraso. Riesgo principal: El talud norte puede deslizarse con las lluvias.`),
  make("m03", "multiproyecto", "HID-0202", "retrasado", "Las bombas importadas pueden quedar retenidas en la aduana",
    `Obras hidráulicas.
HID-0201: una semana (7 días) de retraso. Riesgo principal: Podría faltar personal de soldadura.
HID-0202: diez días de retraso. Riesgo principal: Las bombas importadas pueden quedar retenidas en la aduana.
HID-0203: 8 días de retraso. Riesgo principal: Puede subir el nivel del río.`),
  make("m04", "multiproyecto", "SAL-5002", "retrasado", "El laboratorio podría cambiar los planos otra vez",
    `Portafolio de salud.
SAL-5001: 0 días de retraso; entrega amenazada. Riesgo principal: El cliente puede demorar los pagos.
SAL-5002: 3 días de retraso. Riesgo principal: El laboratorio podría cambiar los planos otra vez.
SAL-5003: 1 día de retraso. Riesgo principal: Puede fallar el ascensor de carga.`),

  make("r01", "sin_riesgo", "EDU-0311", "en_tiempo", null,
    `Biblioteca Oeste, proyecto EDU-0311.
Días de retraso: 0. La fecha de entrega no está amenazada.
Trabajo terminado: estanterías y pisos. La fuga de agua de la semana pasada ya se reparó y el caso está cerrado.
Próximos pasos: instalar lámparas.`),
  make("r02", "sin_riesgo", "PRJ-1765", "retrasado", null,
    `PRJ-1765, Edificio Mirador
Retraso actual: 5 días, causado por una tormenta en octubre. Los daños ya se repararon.
Trabajo terminado: fachada sur. Próximos pasos: ventanas del piso 8.
Presupuesto: dentro de lo previsto.`),
  make("r03", "sin_riesgo", "LOG-7110", "en_tiempo", null,
    `Almacén LOG-7110
Cronograma al día: 0 días de retraso y ninguna amenaza a la entrega.
Seguridad: hubo un accidente leve en agosto; la investigación terminó y las medidas ya se aplicaron.
Próximos pasos: pintar el estacionamiento.`),
  make("r04", "sin_riesgo", "ENE-0844", "retrasado", null,
    `Subestación, ID ENE-0844.
Llevamos 3 días de retraso porque el transformador llegó tarde. Ya está instalado y probado.
Costos: el sobrecosto de 1% ya fue aprobado.
Próximos pasos: capacitar a los operadores.`),
];
