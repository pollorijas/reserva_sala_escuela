// Pruebas de las funciones puras de js/common.js (fechas, bloques, ocupación)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { RAIZ, cargarScripts, evaluar } = require('./cargar');

const c = cargarScripts('js/common.js');
// Las constantes declaradas con const no quedan como propiedades del contexto
const CURSOS_ADMINISTRATIVOS = evaluar(c, 'CURSOS_ADMINISTRATIVOS');

// Datos de ejemplo: 8 bloques de lunes a jueves y 6 de viernes
const bloques = [];
for (let i = 1; i <= 8; i++) bloques.push({ id: i, numero_bloque: i, dia_semana: 'Lunes-Jueves' });
for (let i = 1; i <= 6; i++) bloques.push({ id: 100 + i, numero_bloque: i, dia_semana: 'Viernes' });
const semana = { fecha_inicio: '2026-06-29', fecha_fin: '2026-07-03' };

// La regla de cursos permitidos para el público se lee del script SQL (fuente única)
const sqlSeguridad = fs.readFileSync(path.join(RAIZ, 'db/seguridad.sql'), 'utf8');
const REGLA_PUBLICA = new RegExp(sqlSeguridad.match(/curso ~ '([^']+)'/)[1]);

test('calcularFecha suma días a partir del lunes', () => {
    assert.equal(c.calcularFecha('2026-06-29', 0), '2026-06-29');
    assert.equal(c.calcularFecha('2026-06-29', 4), '2026-07-03'); // cruza de mes
    assert.equal(c.calcularFecha('2026-12-28', 4), '2027-01-01'); // cruza de año
});

test('calcularFecha devuelve vacío sin fecha de inicio', () => {
    assert.equal(c.calcularFecha('', 2), '');
    assert.equal(c.calcularFecha(null, 2), '');
});

test('obtenerLunesSemana devuelve el lunes de cualquier día de esa semana', () => {
    assert.equal(c.obtenerLunesSemana('2026-06-29'), '2026-06-29'); // lunes
    assert.equal(c.obtenerLunesSemana('2026-07-01'), '2026-06-29'); // miércoles
    assert.equal(c.obtenerLunesSemana('2026-07-03'), '2026-06-29'); // viernes
    assert.equal(c.obtenerLunesSemana('2026-07-05'), '2026-06-29'); // domingo pertenece a la semana anterior
});

test('obtenerViernesSemana es el lunes más 4 días', () => {
    assert.equal(c.obtenerViernesSemana('2026-06-29'), '2026-07-03');
});

test('formatearFechaCorta entrega dd/mm/aaaa', () => {
    assert.equal(c.formatearFechaCorta('2026-06-29'), '29/06/2026');
    assert.equal(c.formatearFechaCorta('2026-01-05'), '05/01/2026');
});

test('formatearFechaCorta tolera valores vacíos o inválidos', () => {
    assert.equal(c.formatearFechaCorta(''), '');
    assert.equal(c.formatearFechaCorta(null), '');
    assert.equal(c.formatearFechaCorta('no-es-fecha'), '');
});

test('formatearDiaMes entrega dd/mm', () => {
    assert.equal(c.formatearDiaMes('2026-06-29'), '29/06');
});

test('formatearFecha incluye el día de la semana en español', () => {
    const texto = c.formatearFecha('2026-06-29');
    assert.match(texto, /lunes/i);
    assert.match(texto, /29/);
    assert.match(texto, /2026/);
});

test('calcularTotalBloquesSemana: 4 días de lunes-jueves + viernes', () => {
    assert.equal(c.calcularTotalBloquesSemana(bloques), 8 * 4 + 6); // 38
    assert.equal(c.calcularTotalBloquesSemana([]), 0);
    assert.equal(c.calcularTotalBloquesSemana(null), 0);
});

test('obtenerBloqueParaDia: viernes solo tiene 6 bloques', () => {
    assert.equal(c.obtenerBloqueParaDia(bloques, 7, 4), null);
    assert.equal(c.obtenerBloqueParaDia(bloques, 6, 4).id, 106);
    assert.equal(c.obtenerBloqueParaDia(bloques, 8, 0).id, 8);
    assert.equal(c.obtenerBloqueParaDia(bloques, 1, 3).dia_semana, 'Lunes-Jueves');
});

test('calcularOcupacionPorDia: sin reservas, todo en cero', () => {
    const r = c.calcularOcupacionPorDia(bloques, [], semana);
    assert.equal(r.maxOcupacion.porcentaje, 0);
    assert.equal(r.porDia['Lunes'].total, 8);
    assert.equal(r.porDia['Viernes'].total, 6);
});

test('calcularOcupacionPorDia: identifica el día más ocupado', () => {
    const reservas = [
        { bloque_id: 1, fecha: '2026-06-30' }, // martes
        { bloque_id: 2, fecha: '2026-06-30' },
        { bloque_id: 3, fecha: '2026-06-30' },
        { bloque_id: 1, fecha: '2026-06-29' }  // lunes
    ];
    const r = c.calcularOcupacionPorDia(bloques, reservas, semana);
    assert.equal(r.maxOcupacion.dia, 'Martes');
    assert.equal(r.porDia['Martes'].ocupados, 3);
    assert.equal(r.porDia['Martes'].porcentaje, Math.round(3 / 8 * 100));
    assert.equal(r.porDia['Lunes'].ocupados, 1);
});

test('calcularOcupacionPorDia: el viernes se calcula sobre 6 bloques', () => {
    const reservas = [{ bloque_id: 101, fecha: '2026-07-03' }, { bloque_id: 102, fecha: '2026-07-03' }, { bloque_id: 103, fecha: '2026-07-03' }];
    const r = c.calcularOcupacionPorDia(bloques, reservas, semana);
    assert.equal(r.porDia['Viernes'].porcentaje, 50);
});

test('calcularOcupacionPorDia sin semana no falla', () => {
    const r = c.calcularOcupacionPorDia(bloques, [], null);
    assert.equal(r.maxOcupacion.dia, 'N/A');
});

test('generarOpcionesCursos: 1° a 8° Básico, letras A y B', () => {
    const cursos = c.generarOpcionesCursos();
    assert.equal(cursos.length, 16);
    assert.equal(cursos[0], '1° Básico A');
    assert.equal(cursos[15], '8° Básico B');
});

test('los cursos públicos coinciden con la regla de la base de datos (^[1-8]° Básico [AB]$)', () => {
    // Si esta prueba falla, la política de inserción pública de db/seguridad.sql
    // rechazaría reservas de profesores que el formulario sí permite.
    c.generarOpcionesCursos().forEach(curso => assert.match(curso, REGLA_PUBLICA));
});

test('los cursos administrativos NO cumplen la regla pública de la base de datos', () => {
    CURSOS_ADMINISTRATIVOS.forEach(nombre => assert.doesNotMatch(nombre, REGLA_PUBLICA));
    assert.deepEqual([...CURSOS_ADMINISTRATIVOS], ['Mantención', 'UTP', 'Senda Previene', 'Feriado', 'Vacaciones']);
});

test('los nombres administrativos caben en el campo curso de la base de datos (varchar 25)', () => {
    CURSOS_ADMINISTRATIVOS.forEach(nombre => assert.ok(nombre.length <= 25, nombre));
});

// ---------- Ayudantes de fecha ----------
test('fechaAISO convierte un Date al formato AAAA-MM-DD con ceros', () => {
    assert.equal(c.fechaAISO(new Date(2026, 0, 5)), '2026-01-05');
    assert.equal(c.fechaAISO(new Date(2026, 11, 31)), '2026-12-31');
});

test('fechaChile da el mediodía de Chile (no cambia de día por la zona horaria)', () => {
    const fecha = c.fechaChile('2026-06-29');
    assert.equal(c.fechaAISO(fecha), '2026-06-29');
    assert.equal(fecha.getDay(), 1); // lunes
});

test('nombreDiaDeFecha entrega el día en español, y undefined si la fecha no es válida', () => {
    assert.equal(c.nombreDiaDeFecha('2026-06-29'), 'Lunes');
    assert.equal(c.nombreDiaDeFecha('2026-07-05'), 'Domingo');
    assert.equal(c.nombreDiaDeFecha('2026-07-04'), 'Sábado');
    assert.equal(c.nombreDiaDeFecha('basura'), undefined);
});

test('porcentajeDe redondea y no divide por cero', () => {
    assert.equal(c.porcentajeDe(1, 3), 33);
    assert.equal(c.porcentajeDe(2, 3), 67);
    assert.equal(c.porcentajeDe(5, 0), 0);
    assert.equal(c.porcentajeDe(0, 38), 0);
});

// ---------- Ayudantes de bloques ----------
test('bloquesDelDia: 8 bloques de lunes a jueves y 6 los viernes, ordenados por número', () => {
    assert.equal(c.bloquesDelDia(bloques, 0).length, 8);
    assert.equal(c.bloquesDelDia(bloques, 3).length, 8);
    const viernes = c.bloquesDelDia(bloques, 4);
    assert.equal(viernes.length, 6);
    assert.deepEqual(viernes.map(b => b.numero_bloque), [1, 2, 3, 4, 5, 6]);
});

test('bloquesDelDia sigue lo que define la base de datos (si el viernes tuviera un bloque 7, existe)', () => {
    const conBloqueExtra = [...bloques, { id: 107, numero_bloque: 7, dia_semana: 'Viernes' }];
    assert.equal(c.bloquesDelDia(conBloqueExtra, 4).length, 7);
    assert.equal(c.obtenerBloqueParaDia(conBloqueExtra, 7, 4).id, 107);
    assert.equal(c.calcularTotalBloquesSemana(conBloqueExtra), 8 * 4 + 7);
});

test('numeroMaximoBloque es el número de bloque más alto', () => {
    assert.equal(c.numeroMaximoBloque(bloques), 8);
    assert.equal(c.numeroMaximoBloque([]), 0);
});

test('buscarReserva encuentra por bloque y fecha, y devuelve undefined si está libre', () => {
    const reservas = [{ id: 1, bloque_id: 2, fecha: '2026-06-30' }, { id: 2, bloque_id: 2, fecha: '2026-07-01' }];
    assert.equal(c.buscarReserva(reservas, { id: 2 }, '2026-07-01').id, 2);
    assert.equal(c.buscarReserva(reservas, { id: 2 }, '2026-07-02'), undefined);
    assert.equal(c.buscarReserva(reservas, { id: 3 }, '2026-06-30'), undefined);
});

test('formatearFechaCorta acepta un Date y descarta valores que no son fechas', () => {
    assert.equal(c.formatearFechaCorta(new Date(2026, 5, 29)), '29/06/2026');
    assert.equal(c.formatearFechaCorta('texto cualquiera'), '');
    assert.equal(c.formatearFechaCorta(undefined), '');
});
