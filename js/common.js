// ============================================================
// Configuración de Supabase
// ============================================================
const supabaseUrl = 'https://iuspypmzrwzlqolbkjhl.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml1c3B5cG16cnd6bHFvbGJramhsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjA1OTA5NDIsImV4cCI6MjA3NjE2Njk0Mn0.da86H7bm7lZ5T66qaNyjl1iflQ1xN-iy_5wanhdLzHE';
const supabaseDB = window.supabase.createClient(supabaseUrl, supabaseKey);

// ============================================================
// Constantes del horario
// ============================================================
const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'];
// Nombres indexados como Date.getDay() (el domingo es 0)
const NOMBRES_DIA_JS = ['Domingo', ...DIAS_SEMANA, 'Sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
// Verde institucional: encabezado de los PDF (exportar.js e informe.js).
// Es el mismo color que --color-primario en css/common.css
const COLOR_PDF_ENCABEZADO = [23, 85, 43];
// Rojo de los bloques reservados: el mismo que --color-reservado
const COLOR_PDF_RESERVADO = [248, 205, 202];

// ============================================================
// Bloques del horario
// La estructura (cuántos bloques tiene cada día) viene de la tabla "bloques"
// de la base de datos: una fila por bloque, de tipo 'Lunes-Jueves' o 'Viernes'.
// ============================================================

// Bloques de un día (0 = lunes ... 4 = viernes), ordenados por número
function bloquesDelDia(bloques, diaIndex) {
    const tipo = diaIndex === 4 ? 'Viernes' : 'Lunes-Jueves';
    return bloques
        .filter(b => b.dia_semana === tipo)
        .sort((a, b) => a.numero_bloque - b.numero_bloque);
}

// Bloque con ese número en ese día, o null si ese día no lo tiene
function obtenerBloqueParaDia(bloques, numeroBloque, diaIndex) {
    return bloquesDelDia(bloques, diaIndex).find(b => b.numero_bloque === numeroBloque) || null;
}

// Número de bloque más alto de cualquier día (filas de la tabla del horario)
function numeroMaximoBloque(bloques) {
    return bloques.reduce((maximo, b) => Math.max(maximo, b.numero_bloque), 0);
}

// Total de bloques reservables en la semana
function calcularTotalBloquesSemana(bloques) {
    if (!Array.isArray(bloques)) return 0;
    return DIAS_SEMANA.reduce((total, _, dia) => total + bloquesDelDia(bloques, dia).length, 0);
}

// Reserva de un bloque en una fecha (AAAA-MM-DD), o undefined si está libre
function buscarReserva(reservas, bloque, fecha) {
    return reservas.find(r => r.bloque_id === bloque.id && r.fecha === fecha);
}

// ============================================================
// Utilidades de fechas (zona horaria de Chile)
// ============================================================

// Fecha AAAA-MM-DD como Date a las 12:00 de Chile: el mediodía evita que un
// cambio de zona horaria o de horario de verano la lleve al día anterior o siguiente
function fechaChile(fechaISO) {
    return new Date(fechaISO + 'T12:00:00-03:00');
}

// Date → 'AAAA-MM-DD' con el día local
function fechaAISO(fecha) {
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${fecha.getFullYear()}-${mes}-${dia}`;
}

// Nombre del día de la semana ('Martes') de una fecha AAAA-MM-DD; undefined si no es válida
function nombreDiaDeFecha(fechaISO) {
    return NOMBRES_DIA_JS[fechaChile(fechaISO).getDay()];
}

// Porcentaje entero de una parte sobre un total (0 si el total es 0)
function porcentajeDe(parte, total) {
    return total > 0 ? Math.round(parte / total * 100) : 0;
}

// Acepta 'AAAA-MM-DD' o un Date; devuelve 'dd/mm/aaaa' (vacío si no es una fecha válida)
function formatearFechaCorta(fechaInput) {
    if (!fechaInput) return '';

    let fecha;
    if (fechaInput instanceof Date) fecha = fechaInput;
    else if (/^\d{4}-\d{2}-\d{2}$/.test(fechaInput)) fecha = fechaChile(fechaInput);
    else fecha = new Date(fechaInput);

    if (isNaN(fecha.getTime())) return '';

    const dia = String(fecha.getDate()).padStart(2, '0');
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    return `${dia}/${mes}/${fecha.getFullYear()}`;
}

// Fecha corta sin año (para chips y pestañas): dd/mm
function formatearDiaMes(fechaString) {
    const corta = formatearFechaCorta(fechaString);
    return corta ? corta.substring(0, 5) : '';
}

function formatearFecha(fechaString) {
    if (!fechaString) return '';

    const fecha = fechaChile(fechaString);
    if (isNaN(fecha.getTime())) return '';

    const opciones = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };

    try {
        return new Intl.DateTimeFormat('es-CL', opciones).format(fecha);
    } catch (e) {
        // Navegador sin datos del idioma es-CL
        return `${NOMBRES_DIA_JS[fecha.getDay()].toLowerCase()} ${fecha.getDate()} de ${MESES[fecha.getMonth()]} de ${fecha.getFullYear()}`;
    }
}

// '29 de junio al 3 de julio', o '6 al 10 de julio' si es el mismo mes
function formatearRangoSemana(fechaInicio, fechaFin) {
    const inicio = fechaChile(fechaInicio);
    const fin = fechaChile(fechaFin);
    if (isNaN(inicio.getTime()) || isNaN(fin.getTime())) return '';

    const mismoMes = inicio.getMonth() === fin.getMonth();
    const textoInicio = `${inicio.getDate()}${mismoMes ? '' : ` de ${MESES[inicio.getMonth()]}`}`;
    return `${textoInicio} al ${fin.getDate()} de ${MESES[fin.getMonth()]}`;
}

// La base de datos entrega las horas con segundos: '08:30:00' → '08:30'
function horaCorta(hora) {
    return String(hora || '').slice(0, 5);
}

function formatearHorarioBloque(bloque) {
    return `${horaCorta(bloque.hora_inicio)} - ${horaCorta(bloque.hora_fin)}`;
}

function calcularFecha(fechaInicio, dia) {
    if (!fechaInicio) return '';

    const fecha = fechaChile(fechaInicio);
    fecha.setDate(fecha.getDate() + dia);
    return fechaAISO(fecha);
}

function obtenerLunesSemana(fecha) {
    const fechaObj = fechaChile(fecha);
    const diaSemana = fechaObj.getDay();
    fechaObj.setDate(fechaObj.getDate() + (diaSemana === 0 ? -6 : 1 - diaSemana));
    return fechaAISO(fechaObj);
}

function obtenerViernesSemana(fechaInicio) {
    return calcularFecha(fechaInicio, 4);
}

function hoyISO() {
    return fechaAISO(new Date());
}

// ============================================================
// Sistema de notificaciones (toasts, sin alert bloqueante)
// ============================================================
function obtenerContenedorToasts() {
    let contenedor = document.getElementById('contenedorToasts');
    if (!contenedor) {
        contenedor = document.createElement('div');
        contenedor.id = 'contenedorToasts';
        document.body.appendChild(contenedor);
    }
    return contenedor;
}

function mostrarToast(mensaje, tipo = 'info', duracion = 4500) {
    const contenedor = obtenerContenedorToasts();

    const iconos = { exito: '✅', error: '❌', aviso: '⚠️', info: 'ℹ️' };
    const toast = document.createElement('div');
    toast.className = `toast ${tipo}`;
    toast.setAttribute('role', 'status');

    const icono = document.createElement('span');
    icono.textContent = iconos[tipo] || iconos.info;

    const texto = document.createElement('span');
    texto.textContent = mensaje;

    toast.appendChild(icono);
    toast.appendChild(texto);
    contenedor.appendChild(toast);

    const cerrar = () => {
        toast.classList.add('saliendo');
        setTimeout(() => toast.remove(), 300);
    };

    toast.addEventListener('click', cerrar);
    setTimeout(cerrar, duracion);
}

function mostrarError(mensaje) {
    mostrarToast(mensaje, 'error', 6000);
}

function mostrarExito(mensaje) {
    mostrarToast(mensaje, 'exito');
}

function mostrarAviso(mensaje) {
    mostrarToast(mensaje, 'aviso');
}

// ============================================================
// Selector de semanas deslizable (táctil y con mouse)
// ============================================================
const _selectorSemanas = {
    semanas: [],
    activaId: null,
    onSeleccion: null,
    arrastro: false
};

function inicializarSelectorSemanas(semanas, semanaActivaId, onSeleccion) {
    const contenedor = document.getElementById('selectorSemanas');
    if (!contenedor) return;

    // Ordenar de más antigua a más reciente para que el deslizamiento sea natural
    const ordenadas = [...semanas].sort((a, b) => String(a.fecha_inicio).localeCompare(String(b.fecha_inicio)));

    _selectorSemanas.semanas = ordenadas;
    _selectorSemanas.onSeleccion = onSeleccion;

    contenedor.innerHTML = '';

    if (ordenadas.length === 0) {
        contenedor.innerHTML = '<p class="helper-text">No hay semanas disponibles.</p>';
        return;
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'selector-semanas';

    const flechaIzq = document.createElement('button');
    flechaIzq.type = 'button';
    flechaIzq.className = 'selector-flecha';
    flechaIzq.id = 'flechaSemanaAnterior';
    flechaIzq.setAttribute('aria-label', 'Semana anterior');
    flechaIzq.textContent = '‹';
    flechaIzq.onclick = () => moverSeleccionSemana(-1);

    const flechaDer = document.createElement('button');
    flechaDer.type = 'button';
    flechaDer.className = 'selector-flecha';
    flechaDer.id = 'flechaSemanaSiguiente';
    flechaDer.setAttribute('aria-label', 'Semana siguiente');
    flechaDer.textContent = '›';
    flechaDer.onclick = () => moverSeleccionSemana(1);

    const pista = document.createElement('div');
    pista.className = 'pista-semanas';
    pista.id = 'pistaSemanas';

    ordenadas.forEach(semana => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip-semana';
        chip.dataset.semanaId = semana.id;

        const numero = document.createElement('span');
        numero.className = 'chip-numero';
        numero.textContent = `Semana ${semana.numero_semana}`;
        if (semana.notas) {
            chip.classList.add('con-notas');
            chip.title = 'Esta semana tiene información importante';
        }

        const fechas = document.createElement('span');
        fechas.className = 'chip-fechas';
        fechas.textContent = `${formatearDiaMes(semana.fecha_inicio)} – ${formatearDiaMes(semana.fecha_fin)}`;

        chip.appendChild(numero);
        chip.appendChild(fechas);

        chip.onclick = () => {
            // Ignorar el click que se dispara al soltar un arrastre
            if (_selectorSemanas.arrastro) return;
            seleccionarSemanaDelSelector(semana.id);
        };

        pista.appendChild(chip);
    });

    configurarArrastrePista(pista);

    wrapper.appendChild(flechaIzq);
    wrapper.appendChild(pista);
    wrapper.appendChild(flechaDer);
    contenedor.appendChild(wrapper);

    marcarSemanaActiva(semanaActivaId, true);
}

// Arrastre con mouse (en pantallas táctiles el scroll nativo ya funciona).
// El arrastre solo comienza cuando el mouse se mueve más de 5 píxeles con el
// botón presionado. Capturar el mouse desde el primer momento haría que un
// simple click sobre una semana se enviara a la lista y no a la semana.
function configurarArrastrePista(pista) {
    const UMBRAL_ARRASTRE = 5;
    let presionado = false;
    let arrastrando = false;
    let inicioX = 0;
    let scrollInicial = 0;

    pista.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        presionado = true;
        arrastrando = false;
        _selectorSemanas.arrastro = false;
        inicioX = e.clientX;
        scrollInicial = pista.scrollLeft;
    });

    pista.addEventListener('pointermove', (e) => {
        if (!presionado) return;
        const delta = e.clientX - inicioX;

        if (!arrastrando && Math.abs(delta) > UMBRAL_ARRASTRE) {
            arrastrando = true;
            _selectorSemanas.arrastro = true;
            pista.classList.add('arrastrando');
            pista.setPointerCapture(e.pointerId);
        }

        if (arrastrando) pista.scrollLeft = scrollInicial - delta;
    });

    const terminar = (e) => {
        if (!presionado) return;
        presionado = false;
        if (!arrastrando) return;

        arrastrando = false;
        pista.classList.remove('arrastrando');
        if (e.pointerId !== undefined && pista.hasPointerCapture(e.pointerId)) {
            pista.releasePointerCapture(e.pointerId);
        }
        // Dejar pasar el evento click antes de limpiar la marca de arrastre
        setTimeout(() => { _selectorSemanas.arrastro = false; }, 50);
    };

    pista.addEventListener('pointerup', terminar);
    pista.addEventListener('pointercancel', terminar);
}

function moverSeleccionSemana(direccion) {
    const { semanas, activaId } = _selectorSemanas;
    const indice = semanas.findIndex(s => s.id == activaId);
    const nuevoIndice = indice + direccion;

    if (nuevoIndice < 0 || nuevoIndice >= semanas.length) return;
    seleccionarSemanaDelSelector(semanas[nuevoIndice].id);
}

function seleccionarSemanaDelSelector(semanaId) {
    const semana = _selectorSemanas.semanas.find(s => s.id == semanaId);
    if (!semana) return;

    marcarSemanaActiva(semanaId, false);

    if (typeof _selectorSemanas.onSeleccion === 'function') {
        _selectorSemanas.onSeleccion(semana);
    }
}

function marcarSemanaActiva(semanaId, instantaneo = false) {
    _selectorSemanas.activaId = semanaId;

    const pista = document.getElementById('pistaSemanas');
    if (!pista) return;

    let chipActivo = null;
    pista.querySelectorAll('.chip-semana').forEach(chip => {
        const esActivo = chip.dataset.semanaId == semanaId;
        chip.classList.toggle('activo', esActivo);
        if (esActivo) chipActivo = chip;
    });

    // Habilitar/deshabilitar flechas en los extremos
    const indice = _selectorSemanas.semanas.findIndex(s => s.id == semanaId);
    const flechaIzq = document.getElementById('flechaSemanaAnterior');
    const flechaDer = document.getElementById('flechaSemanaSiguiente');
    if (flechaIzq) flechaIzq.disabled = indice <= 0;
    if (flechaDer) flechaDer.disabled = indice === -1 || indice >= _selectorSemanas.semanas.length - 1;

    // Centrar el chip seleccionado en la pista
    if (chipActivo) {
        const destino = chipActivo.offsetLeft - (pista.clientWidth - chipActivo.offsetWidth) / 2;
        if (instantaneo) {
            pista.scrollTo({ left: destino });
        } else {
            pista.scrollTo({ left: destino, behavior: 'smooth' });
        }
    }
}

// ============================================================
// Renderizado compartido del horario
// Tabla en escritorio + tarjetas por día en móviles.
// ============================================================
const _estadoHorario = {
    parametros: null,
    diaMovil: 0
};

// Curso y profesor de una reserva como dos <span> (texto plano, nunca HTML)
function crearSpansReserva(reserva) {
    return [['curso', reserva.curso], ['profesor', reserva.profesor]].map(([clase, texto]) => {
        const span = document.createElement('span');
        span.className = clase;
        span.textContent = texto;
        return span;
    });
}

// Botón de un bloque del horario, común a la tabla y a las tarjetas del celular:
// define qué hace al tocarlo, su descripción para lectores de pantalla y las
// clases de estado (día pasado, uso administrativo). El contenido lo agrega cada vista.
function crearBotonBloque(bloque, dia, reserva) {
    const { semana, onLibre, onOcupada, textoOcupado = 'Ver' } = _estadoHorario.parametros;
    const nombreDia = DIAS_SEMANA[dia];
    const fecha = calcularFecha(semana.fecha_inicio, dia);
    const lugar = `${nombreDia} ${formatearDiaMes(fecha)}, bloque ${bloque.numero_bloque}, ${formatearHorarioBloque(bloque)}`;

    const boton = document.createElement('button');
    boton.type = 'button';
    if (fecha < hoyISO()) boton.classList.add('pasado');

    if (reserva) {
        if (CURSOS_ADMINISTRATIVOS.includes(reserva.curso)) boton.classList.add('administrativo');
        boton.title = `Curso: ${reserva.curso}\nProfesor: ${reserva.profesor}\nActividad: ${reserva.actividad || 'Ninguna'}`;
        boton.setAttribute('aria-label', `${textoOcupado} reserva: ${lugar}, ${reserva.curso}, ${reserva.profesor}`);
        boton.onclick = () => onOcupada(reserva, bloque, dia, nombreDia);
    } else {
        boton.title = 'Click para registrar uso';
        boton.setAttribute('aria-label', `Reservar: ${lugar}`);
        boton.onclick = () => onLibre(bloque, dia, nombreDia);
    }
    return boton;
}

// parametros: { bloques, reservas, semana, onLibre(bloque, diaIndex, nombreDia), onOcupada(reserva, bloque, diaIndex, nombreDia), textoOcupado }
function renderizarHorario(parametros) {
    _estadoHorario.parametros = parametros;

    // Por defecto mostrar el día de hoy si cae dentro de la semana
    const hoy = hoyISO();
    let diaHoy = -1;
    for (let d = 0; d < 5; d++) {
        if (calcularFecha(parametros.semana.fecha_inicio, d) === hoy) diaHoy = d;
    }
    if (diaHoy >= 0) _estadoHorario.diaMovil = diaHoy;

    renderizarTablaEscritorio();
    renderizarVistaMovil();
}

function renderizarTablaEscritorio() {
    const { bloques, reservas, semana } = _estadoHorario.parametros;
    const encabezado = document.getElementById('encabezadoTabla');
    const cuerpo = document.getElementById('cuerpoTabla');
    if (!cuerpo) return;

    encabezado.innerHTML = '';
    cuerpo.innerHTML = '';

    if (!semana) {
        cuerpo.innerHTML = '<tr><td>No hay semana seleccionada</td></tr>';
        return;
    }

    // Encabezado: cada día con su fecha, y el día de hoy destacado
    const crearEncabezado = (titulo, detalle = '') => {
        const th = document.createElement('th');
        th.scope = 'col';
        th.textContent = titulo;
        if (detalle) {
            const small = document.createElement('small');
            small.textContent = detalle;
            th.appendChild(small);
        }
        return th;
    };

    encabezado.appendChild(crearEncabezado('Bloque'));
    DIAS_SEMANA.forEach((nombreDia, dia) => {
        const fecha = calcularFecha(semana.fecha_inicio, dia);
        const esHoy = fecha === hoyISO();
        const th = crearEncabezado(nombreDia, formatearDiaMes(fecha) + (esHoy ? ' · hoy' : ''));
        th.classList.toggle('hoy', esHoy);
        encabezado.appendChild(th);
    });

    for (let bloqueNum = 1; bloqueNum <= numeroMaximoBloque(bloques); bloqueNum++) {
        const fila = document.createElement('tr');

        const bloqueLJ = obtenerBloqueParaDia(bloques, bloqueNum, 0);
        const celdaBloque = crearEncabezado(String(bloqueNum), bloqueLJ ? formatearHorarioBloque(bloqueLJ) : '-');
        celdaBloque.scope = 'row';
        fila.appendChild(celdaBloque);

        for (let dia = 0; dia < 5; dia++) {
            const celdaDia = document.createElement('td');
            const bloque = obtenerBloqueParaDia(bloques, bloqueNum, dia);

            if (bloque) {
                const reserva = buscarReserva(reservas, bloque, calcularFecha(semana.fecha_inicio, dia));
                const boton = crearBotonBloque(bloque, dia, reserva);

                if (reserva) {
                    boton.classList.add('bloque-ocupado');
                    boton.append(...crearSpansReserva(reserva));
                } else {
                    boton.classList.add('bloque-libre');
                    boton.textContent = boton.classList.contains('pasado') ? 'Libre' : '+ Reservar';
                }
                celdaDia.appendChild(boton);
            } else {
                // Los viernes tienen menos bloques: la celda queda vacía
                celdaDia.className = 'bloque-no-disponible';
                celdaDia.title = 'Bloque no disponible para este día';
            }

            fila.appendChild(celdaDia);
        }

        cuerpo.appendChild(fila);
    }
}

function renderizarVistaMovil() {
    const contenedor = document.getElementById('vistaMovil');
    if (!contenedor || !_estadoHorario.parametros) return;

    const { bloques, reservas, semana, textoOcupado = 'Ver' } = _estadoHorario.parametros;
    contenedor.innerHTML = '';

    if (!semana) {
        contenedor.innerHTML = '<p class="helper-text">No hay semana seleccionada</p>';
        return;
    }

    // Pestañas de días
    const tabs = document.createElement('div');
    tabs.className = 'tabs-dias';

    for (let d = 0; d < 5; d++) {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'tab-dia' + (d === _estadoHorario.diaMovil ? ' activo' : '');

        const nombre = document.createElement('span');
        nombre.className = 'dia-nombre';
        nombre.textContent = DIAS_CORTOS[d];

        const fecha = document.createElement('span');
        fecha.className = 'dia-fecha';
        fecha.textContent = formatearDiaMes(calcularFecha(semana.fecha_inicio, d));

        // Bloques libres del día, para elegir sin tener que abrir cada pestaña
        const fechaDia = calcularFecha(semana.fecha_inicio, d);
        const libresDia = bloquesDelDia(bloques, d).filter(b => !buscarReserva(reservas, b, fechaDia)).length;
        const libres = document.createElement('span');
        libres.className = 'dia-libres';
        libres.textContent = `${libresDia} ${libresDia === 1 ? 'libre' : 'libres'}`;

        tab.setAttribute('aria-pressed', String(d === _estadoHorario.diaMovil));
        tab.append(nombre, fecha, libres);
        tab.onclick = () => {
            _estadoHorario.diaMovil = d;
            renderizarVistaMovil();
            // Al redibujar se pierde el foco: se devuelve a la pestaña elegida
            contenedor.querySelector('.tab-dia.activo').focus();
        };

        tabs.appendChild(tab);
    }

    contenedor.appendChild(tabs);

    // Tarjetas de bloques del día seleccionado
    const lista = document.createElement('div');
    lista.className = 'lista-bloques-dia';

    const dia = _estadoHorario.diaMovil;
    const fecha = calcularFecha(semana.fecha_inicio, dia);

    const crearSpan = (clase, texto) => {
        const span = document.createElement('span');
        span.className = clase;
        span.textContent = texto;
        return span;
    };

    bloquesDelDia(bloques, dia).forEach(bloque => {
        const reserva = buscarReserva(reservas, bloque, fecha);
        const tarjeta = crearBotonBloque(bloque, dia, reserva);
        tarjeta.classList.add('tarjeta-bloque', reserva ? 'ocupado' : 'libre');

        const hora = crearSpan('bloque-hora', '');
        hora.append(
            crearSpan('numero', `Bloque ${bloque.numero_bloque}`),
            crearSpan('horas', formatearHorarioBloque(bloque))
        );

        const detalle = crearSpan('bloque-detalle', '');
        if (reserva) detalle.append(...crearSpansReserva(reserva));
        else detalle.append(crearSpan('estado-libre', 'Disponible'));

        tarjeta.append(hora, detalle, crearSpan('bloque-accion', reserva ? textoOcupado : '+ Reservar'));
        lista.appendChild(tarjeta);
    });

    contenedor.appendChild(lista);
}

// ============================================================
// Insignia de la escuela en los PDF
// Usa la imagen ya cargada en el encabezado de la página. Si no se pudo
// cargar, el PDF se genera igual, sin la insignia.
// ============================================================
function agregarInsigniaPDF(doc, x, y, alto) {
    const insignia = document.querySelector('.barra-superior img');
    if (!insignia || !insignia.complete || !insignia.naturalWidth) return;

    const ancho = alto * insignia.naturalWidth / insignia.naturalHeight;
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, ancho + 2, alto + 2, 1, 1, 'F');
    doc.addImage(insignia, 'PNG', x + 1, y + 1, ancho, alto);
}

// ============================================================
// Ocupación por día (compartido)
// ============================================================
function calcularOcupacionPorDia(bloques, reservas, semana) {
    let maxOcupacion = { dia: 'N/A', porcentaje: 0 };
    const ocupacion = {};

    if (!semana) return { porDia: ocupacion, maxOcupacion };

    DIAS_SEMANA.forEach((dia, index) => {
        const bloquesDia = bloquesDelDia(bloques, index);
        const fecha = calcularFecha(semana.fecha_inicio, index);
        const ocupadosDia = bloquesDia.filter(bloque => buscarReserva(reservas, bloque, fecha)).length;

        const porcentajeDia = porcentajeDe(ocupadosDia, bloquesDia.length);
        ocupacion[dia] = { ocupados: ocupadosDia, total: bloquesDia.length, porcentaje: porcentajeDia };

        if (porcentajeDia > maxOcupacion.porcentaje) {
            maxOcupacion = { dia, porcentaje: porcentajeDia };
        }
    });

    return { porDia: ocupacion, maxOcupacion };
}

// ============================================================
// Cursos
// ============================================================

// Opciones adicionales que solo ve el administrador (bloqueos de
// sala por mantención, actividades internas, feriados, etc.)
const CURSOS_ADMINISTRATIVOS = ['Mantención', 'UTP', 'Senda Previene', 'Feriado', 'Vacaciones'];

// Cursos de 1° a 8° Básico, letras A y B ('1° Básico A', ..., '8° Básico B').
// Coincide con la regla de la base de datos: ^[1-8]° Básico [AB]$
function generarOpcionesCursos() {
    const cursos = [];
    for (let nivel = 1; nivel <= 8; nivel++) {
        ['A', 'B'].forEach(letra => cursos.push(`${nivel}° Básico ${letra}`));
    }
    return cursos;
}

function cargarCursosEnSelect(selectElement, cursoSeleccionado = '', incluirAdministrativos = false) {
    selectElement.innerHTML = '<option value="">Seleccione un curso</option>';

    const crearOpcion = (valor) => {
        const option = document.createElement('option');
        option.value = valor;
        option.textContent = valor;
        if (cursoSeleccionado && valor === cursoSeleccionado) {
            option.selected = true;
        }
        return option;
    };

    const grupoCursos = document.createElement('optgroup');
    grupoCursos.label = 'Cursos';
    generarOpcionesCursos().forEach(curso => grupoCursos.appendChild(crearOpcion(curso)));
    selectElement.appendChild(grupoCursos);

    if (incluirAdministrativos) {
        const grupoAdmin = document.createElement('optgroup');
        grupoAdmin.label = 'Uso administrativo';
        CURSOS_ADMINISTRATIVOS.forEach(nombre => grupoAdmin.appendChild(crearOpcion(nombre)));
        selectElement.appendChild(grupoAdmin);
    }
}

// ============================================================
// Comportamiento general de la página
// ============================================================

// Prevenir envío accidental con Enter fuera de los campos de texto.
// En botones y enlaces Enter sí debe funcionar: es la forma de activarlos con el teclado.
document.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && !['TEXTAREA', 'INPUT', 'BUTTON', 'A'].includes(e.target.tagName)) {
        e.preventDefault();
    }
});
