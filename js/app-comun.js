// ============================================================
// Lógica compartida por las páginas de administradores y profesores
//
// Aquí vive todo lo que era idéntico en app-admin.js y app-profesores.js.
// Cada página se registra con registrarApp({...}) indicando solo lo que la
// distingue (qué hacer al tocar un bloque, cómo dibujar el panel de la
// semana, si ve los cursos administrativos).
//
// Secciones de este archivo:
//   1. Estado global
//   2. Registro de la página
//   3. Inicialización y carga de datos (bloques, semanas, reservas)
//   4. Piezas del panel de información de la semana
//   5. Formulario de reserva (abrir, leer, cerrar)
//
// Debe cargarse después de common.js y antes de app-admin.js / app-profesores.js.
// ============================================================

// ============================================================
// 1. Estado global
// ============================================================
let semanaActual = null;
let listaSemanas = [];
let bloques = [];
let reservas = [];

// ============================================================
// 2. Registro de la página
// ============================================================
let _app = null;

// configuracion:
//   onLibre(bloque, dia, nombreDia)                 → al tocar un bloque libre (obligatorio)
//   onOcupada(reserva, bloque, dia, nombreDia)      → al tocar un bloque ocupado (obligatorio)
//   actualizarInfoSemana()                          → dibuja el panel de la semana (obligatorio)
//   alAbrirRegistro()                               → opcional: prepara lo propio de la página al abrir
//                                                     el formulario para un bloque libre
//   mensajeSinSemanas                               → aviso cuando no hay semanas creadas
//   textoOcupado                                    → acción que se ofrece en un bloque reservado ('Ver' o 'Editar')
//   cursosAdministrativos                           → true si el selector de curso incluye
//                                                     Mantención, UTP, Feriado, etc.
function registrarApp(configuracion) {
    ['onLibre', 'onOcupada', 'actualizarInfoSemana'].forEach(nombre => {
        if (typeof configuracion[nombre] !== 'function') {
            throw new Error(`registrarApp: falta la función "${nombre}"`);
        }
    });

    _app = {
        mensajeSinSemanas: 'No hay semanas disponibles.',
        textoOcupado: 'Ver',
        cursosAdministrativos: false,
        ...configuracion
    };
}

function obtenerApp() {
    if (!_app) throw new Error('La página debe llamar a registrarApp() antes de cargar datos');
    return _app;
}

// ============================================================
// 3. Inicialización y carga de datos
// ============================================================
// Los bloques se piden en paralelo con las semanas (no dependen entre sí);
// cargarReservasSemana espera a que estén listos solo cuando va a dibujar el horario.
let _bloquesListos = Promise.resolve();

async function iniciarApp() {
    _bloquesListos = cargarBloques();
    await cargarSemanas();
}

async function cargarBloques() {
    const { data, error } = await supabaseDB
        .from('bloques')
        .select('*')
        .order('dia_semana')
        .order('numero_bloque');

    if (error) {
        console.error('Error cargando bloques:', error);
        mostrarError('Error al cargar bloques horarios: ' + error.message);
        return;
    }

    bloques = data;
}

// Carga las semanas, arma el selector deslizable y abre la semana actual
async function cargarSemanas() {
    const app = obtenerApp();

    const { data, error } = await supabaseDB
        .from('semanas')
        .select('*')
        .order('fecha_inicio', { ascending: false });

    if (error) {
        console.error('Error cargando semanas:', error);
        mostrarError('Error al cargar semanas: ' + error.message);
        return;
    }

    listaSemanas = data || [];

    if (listaSemanas.length === 0) {
        inicializarSelectorSemanas([], null, null);
        mostrarAviso(app.mensajeSinSemanas);
        return;
    }

    // La semana actual es la que contiene la fecha de hoy; si no hay, la más reciente
    semanaActual = buscarSemanaDeHoy() || listaSemanas[0];

    inicializarSelectorSemanas(listaSemanas, semanaActual.id, async (semana) => {
        semanaActual = semana;
        await cargarReservasSemana(semana.id);
    });

    await cargarReservasSemana(semanaActual.id);
}

// Semana que contiene la fecha de hoy, o undefined si no está creada
function buscarSemanaDeHoy() {
    const hoy = hoyISO();
    return listaSemanas.find(semana => semana.fecha_inicio <= hoy && semana.fecha_fin >= hoy);
}

function irASemanaDeHoy() {
    const semana = buscarSemanaDeHoy();
    if (semana) seleccionarSemanaDelSelector(semana.id);
}

async function cargarReservasSemana(semanaId) {
    const app = obtenerApp();

    const { data, error } = await supabaseDB
        .from('reservas')
        .select('*')
        .eq('semana_id', semanaId);

    if (error) {
        console.error('Error cargando reservas:', error);
        mostrarError('Error al cargar reservas: ' + error.message);
        return;
    }

    reservas = data || [];
    await _bloquesListos;

    renderizarHorario({
        bloques,
        reservas,
        semana: semanaActual,
        onLibre: app.onLibre,
        onOcupada: app.onOcupada,
        textoOcupado: app.textoOcupado
    });

    app.actualizarInfoSemana();
}

// ============================================================
// 4. Piezas del panel de información de la semana
//    Cada página las combina a su manera en actualizarInfoSemana().
// ============================================================

// Devuelve el contenedor del panel, o null (escribiendo un aviso) si no hay semana
function prepararPanelSemana() {
    const contenedor = document.getElementById('infoSemana');
    if (!semanaActual) {
        contenedor.innerHTML = '<p>No hay semana seleccionada</p>';
        return null;
    }
    return contenedor;
}

function calcularEstadisticasSemana() {
    const ocupados = reservas.length;
    const total = calcularTotalBloquesSemana(bloques);
    return {
        ocupados,
        total,
        libres: total - ocupados,
        porcentaje: porcentajeDe(ocupados, total)
    };
}

// Una línea con la semana, los bloques libres y reservados, y (opcional) datos extra
function htmlEncabezadoSemana(estadisticas, htmlExtra = '') {
    const semanaDeHoy = buscarSemanaDeHoy();
    const botonHoy = semanaDeHoy && semanaDeHoy.id !== semanaActual.id
        ? '<button type="button" class="btn-hoy" onclick="irASemanaDeHoy()">Ir a hoy</button>'
        : '';

    return `
        <div class="info-semana-header">
            <div class="info-semana-titulo">
                <h3>Semana ${semanaActual.numero_semana}</h3>
                <p>${formatearRangoSemana(semanaActual.fecha_inicio, semanaActual.fecha_fin)}</p>
                ${botonHoy}
            </div>
            ${htmlExtra}
            <div class="detalles-estadistica">
                <span class="leyenda libre"><strong>${estadisticas.libres}</strong> libres</span>
                <span class="leyenda ocupado"><strong>${estadisticas.ocupados}</strong> reservados</span>
            </div>
        </div>
    `;
}

// Contenedor de las notas. El texto se escribe después con mostrarNotasSemana().
// htmlExtra: contenido adicional a la derecha (p. ej. el botón de editar)
function htmlNotasSemana(htmlExtra = '') {
    return `
        <div class="notas-semana-container ${!semanaActual.notas ? 'sin-notas' : ''}">
            <strong class="notas-semana-titulo">Información importante</strong>
            <div class="notas-semana-contenido" id="notasSemanaContenido"></div>
            <button type="button" class="btn-ver-mas" id="btnVerMasNotas" aria-expanded="false" onclick="alternarNotasSemana()" hidden>Ver más</button>
            ${htmlExtra}
        </div>
    `;
}

// Las notas se asignan como texto (no como HTML) para que ningún carácter como
// "<" se interprete como una etiqueta. Con mensajeVacio en '' el contenedor queda
// vacío y el CSS muestra el mensaje por defecto.
function mostrarNotasSemana(mensajeVacio = '') {
    document.getElementById('notasSemanaContenido').textContent = semanaActual.notas || mensajeVacio;
    ajustarBotonVerMas();
}

// Las notas largas se muestran en dos líneas para no empujar el horario hacia
// abajo. El botón "Ver más" aparece solo si hay texto que no se alcanza a ver.
function ajustarBotonVerMas() {
    const contenido = document.getElementById('notasSemanaContenido');
    const boton = document.getElementById('btnVerMasNotas');
    if (!contenido || !boton || contenido.classList.contains('expandido')) return;
    boton.hidden = contenido.scrollHeight <= contenido.clientHeight + 1;
}

function alternarNotasSemana() {
    const boton = document.getElementById('btnVerMasNotas');
    const expandido = document.getElementById('notasSemanaContenido').classList.toggle('expandido');
    boton.textContent = expandido ? 'Ver menos' : 'Ver más';
    boton.setAttribute('aria-expanded', String(expandido));
    ajustarBotonVerMas();
}

// Al girar el teléfono o cambiar el ancho, las notas pueden pasar a caber (o no)
window.onresize = ajustarBotonVerMas;

// ============================================================
// 5. Formulario de reserva
// ============================================================

// Abre el formulario para registrar una reserva en un bloque libre
function abrirModalRegistro(bloque, dia, nombreDia) {
    if (!semanaActual) return;
    const app = obtenerApp();

    document.getElementById('bloqueSeleccionado').value = bloque.id;
    document.getElementById('fechaSeleccionada').value = calcularFecha(semanaActual.fecha_inicio, dia);

    document.getElementById('tituloModalRegistro').textContent =
        `Registrar Uso - ${nombreDia} Bloque ${bloque.numero_bloque} (${formatearHorarioBloque(bloque)})`;

    document.getElementById('formRegistro').reset();
    cargarCursosEnSelect(document.getElementById('inputCurso'), '', app.cursosAdministrativos);

    if (app.alAbrirRegistro) app.alAbrirRegistro();

    mostrarModal('modalRegistro', 'inputCurso');
}

// Lee los campos del formulario como una reserva lista para guardar
function leerDatosFormularioReserva() {
    return {
        semana_id: semanaActual.id,
        bloque_id: parseInt(document.getElementById('bloqueSeleccionado').value),
        curso: document.getElementById('inputCurso').value.trim(),
        profesor: document.getElementById('inputProfesor').value.trim(),
        actividad: document.getElementById('inputActividad').value.trim(),
        observaciones: document.getElementById('inputObservaciones').value.trim(),
        fecha: document.getElementById('fechaSeleccionada').value
    };
}

// Abre una ventana y lleva el foco a uno de sus elementos, para poder
// seguir con el teclado sin recorrer la página que queda detrás
let _elementoPrevio = null;

function mostrarModal(idModal, idFoco) {
    _elementoPrevio = document.activeElement;
    document.getElementById(idModal).style.display = 'block';
    document.getElementById(idFoco).focus();
}

// Cierra la ventana y devuelve el foco al bloque desde el que se abrió
function ocultarModal(idModal) {
    document.getElementById(idModal).style.display = 'none';
    if (_elementoPrevio && _elementoPrevio.isConnected) _elementoPrevio.focus();
    _elementoPrevio = null;
}

function cerrarModal() {
    ocultarModal('modalRegistro');
    document.getElementById('formRegistro').reset();
}
