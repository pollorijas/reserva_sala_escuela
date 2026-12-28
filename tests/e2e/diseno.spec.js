// Pruebas del diseño: adaptación a pantallas, colores de estado, notas largas y teclado
const { test, expect } = require('@playwright/test');
const { prepararPagina, crearDatos, CELDA_MARTES_BLOQUE_2 } = require('./ayudas');

const CELULAR = { width: 360, height: 740 };
const NOTA_LARGA = Array.from({ length: 12 }, (_, i) => `Línea ${i + 1} de una nota extensa para los profesores.`).join('\n');

async function abrir(page, pagina, datos = crearDatos()) {
    const registro = await prepararPagina(page, { sesionAdmin: pagina === 'admin', datos });
    await page.goto(`/${pagina}.html`);
    await expect(page.locator('#infoSemana h3')).toBeVisible();
    return registro;
}

for (const pagina of ['profesores', 'admin']) {
    test.describe(`Adaptación a pantallas: ${pagina}`, () => {
        for (const [width, height] of [[320, 568], [360, 740], [412, 915], [699, 900], [700, 900], [768, 1024], [1024, 768], [1366, 768], [1920, 1080]]) {
            test(`${width}×${height}: sin desborde y con la vista que corresponde`, async ({ page }) => {
                await page.setViewportSize({ width, height });
                await abrir(page, pagina);
                const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
                expect(desborde).toBeLessThanOrEqual(0);
                await expect(page.locator('#tabla-container')).toBeVisible({ visible: width >= 700 });
                await expect(page.locator('#vistaMovil')).toBeVisible({ visible: width < 700 });
            });
        }

        // Cada teléfono usa su propia letra: con una más ancha tampoco debe desbordarse
        for (const width of [320, 360, 700]) {
            test(`${width} px con una letra más ancha: sin desborde`, async ({ page }) => {
                await page.setViewportSize({ width, height: 740 });
                await abrir(page, pagina);
                await page.addStyleTag({ content: 'body { font-family: "DejaVu Sans", Verdana, sans-serif; letter-spacing: 0.3px; }' });
                const { desborde, cortados } = await page.evaluate(() => ({
                    desborde: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                    cortados: [...document.querySelectorAll('.tab-dia, .tarjeta-bloque, .bloque-detalle, .tabla-horarios th, .bloque-libre')]
                        .filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent)
                }));
                expect(desborde).toBeLessThanOrEqual(0);
                expect(cortados).toEqual([]);
            });
        }

        test('en un notebook (1366×768) el horario empieza dentro de los primeros dos tercios de la pantalla', async ({ page }) => {
            await page.setViewportSize({ width: 1366, height: 768 });
            await abrir(page, pagina);
            const caja = await page.locator('#tabla-container').boundingBox();
            expect(caja.y).toBeLessThanOrEqual(512);
        });

        test('la insignia mide el doble en un computador que en el celular o tablet', async ({ page }) => {
            const alto = async () => (await page.locator('.barra-superior img').boundingBox()).height;
            await page.setViewportSize({ width: 1366, height: 768 });
            await abrir(page, pagina);
            expect(await alto()).toBe(108);
            await page.setViewportSize({ width: 768, height: 1024 });
            expect(await alto()).toBe(54);
            await page.setViewportSize(CELULAR);
            expect(await alto()).toBe(48);
        });

        test('la insignia se carga y las horas no muestran segundos', async ({ page }) => {
            await abrir(page, pagina);
            expect(await page.locator('.barra-superior img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
            await expect(page.locator('#cuerpoTabla th').first()).toContainText('08:30 - 09:15');
            await expect(page.locator('#cuerpoTabla')).not.toContainText('08:30:00');
        });

        test('en el celular el formulario sube desde abajo y cabe en la pantalla', async ({ page }) => {
            await page.setViewportSize(CELULAR);
            await abrir(page, pagina);
            await page.locator('.tarjeta-bloque.ocupado').first().click();
            const ventana = page.locator('.modal:visible .modal-content');
            await expect.poll(async () => {
                const caja = await ventana.boundingBox();
                return Math.round(caja.y + caja.height);
            }).toBe(CELULAR.height);
            expect((await ventana.boundingBox()).y).toBeGreaterThan(0);
        });
    });
}

test.describe('Estados del horario', () => {
    test('destaca el día de hoy y atenúa solo los días pasados', async ({ page }) => {
        await abrir(page, 'profesores'); // hoy es martes 30/06
        await expect(page.locator('#encabezadoTabla .hoy')).toHaveText(/Martes.*30\/06 · hoy/);
        await expect(page.locator('#cuerpoTabla td:nth-child(2) .pasado')).toHaveCount(8); // lunes
        await expect(page.locator('#cuerpoTabla .pasado')).toHaveCount(8);
        await expect(page.locator('#cuerpoTabla .bloque-libre.pasado').first()).toHaveText('Libre');
        await expect(page.locator('#cuerpoTabla .bloque-libre:not(.pasado)').first()).toHaveText('+ Reservar');
    });

    test('un bloque reservado se ve rojo y uno libre blanco, en la tabla y en el celular', async ({ page }) => {
        const fondo = (selector) => page.locator(selector).first().evaluate(e => getComputedStyle(e).backgroundColor);
        await abrir(page, 'profesores');
        expect(await fondo('.bloque-ocupado:not(.pasado)')).toBe('rgb(248, 205, 202)');
        expect(await fondo('.bloque-libre:not(.pasado)')).toBe('rgb(255, 255, 255)');
        await page.setViewportSize(CELULAR);
        expect(await fondo('.tarjeta-bloque.ocupado')).toBe('rgb(248, 205, 202)');
        expect(await fondo('.tarjeta-bloque.libre')).toBe('rgb(255, 255, 255)');
    });

    test('los usos administrativos se distinguen de una clase', async ({ page }) => {
        const datos = crearDatos();
        datos.reservas[0].curso = 'Feriado';
        await abrir(page, 'profesores', datos);
        await expect(page.locator('.bloque-ocupado.administrativo')).toHaveCount(1);
        await expect(page.locator('.bloque-ocupado.administrativo')).toContainText('Feriado');
    });

    test('el profesor puede "Ver" y el administrador "Editar" un bloque reservado', async ({ page }) => {
        await page.setViewportSize(CELULAR);
        await abrir(page, 'profesores');
        await expect(page.locator('.tarjeta-bloque.ocupado .bloque-accion').first()).toHaveText('Ver');
        await expect(page.locator('.acciones-admin')).toHaveCount(0);
        await page.unrouteAll();
        await abrir(page, 'admin');
        await expect(page.locator('.tarjeta-bloque.ocupado .bloque-accion').first()).toHaveText('Editar');
    });

    test('en el celular el texto de todos los bloques queda alineado', async ({ page }) => {
        await page.setViewportSize(CELULAR);
        const datos = crearDatos();
        const horas = ['08:30:00', '09:15:00', '10:15:00', '11:11:00', '12:00:00', '12:45:00', '14:15:00', '15:00:00'];
        datos.bloques.forEach(b => { b.hora_inicio = b.hora_fin = horas[b.numero_bloque - 1]; });
        await abrir(page, 'profesores', datos);
        const izquierdas = await page.locator('.bloque-detalle').evaluateAll(es => es.map(e => Math.round(e.getBoundingClientRect().left)));
        expect(new Set(izquierdas).size).toBe(1);
    });

    test('cada día del celular indica cuántos bloques libres le quedan', async ({ page }) => {
        await page.setViewportSize(CELULAR);
        await abrir(page, 'profesores');
        await expect(page.locator('.dia-libres')).toHaveText(['8 libres', '6 libres', '8 libres', '8 libres', '5 libres']);
    });
});

test('"Ir a hoy" aparece solo en otras semanas y vuelve a la actual', async ({ page }) => {
    await abrir(page, 'profesores');
    await expect(page.locator('.btn-hoy')).toHaveCount(0);
    await page.click('#flechaSemanaAnterior');
    await expect(page.locator('#infoSemana h3')).toHaveText('Semana 17');
    await page.click('.btn-hoy');
    await expect(page.locator('#infoSemana h3')).toHaveText('Semana 18');
    await expect(page.locator('.chip-semana.activo')).toContainText('Semana 18');
});

test('una nota larga ocupa dos líneas y se abre con "Ver más"', async ({ page }) => {
    const datos = crearDatos();
    datos.semanas[2].notas = NOTA_LARGA;
    await abrir(page, 'admin', datos);
    const nota = page.locator('#notasSemanaContenido');
    const alto = async () => (await nota.boundingBox()).height;

    const contraida = await alto();
    expect(contraida).toBeLessThan(50);
    await page.click('#btnVerMasNotas');
    expect(await alto()).toBeGreaterThan(contraida * 3);
    await page.click('#btnVerMasNotas');
    expect(await alto()).toBe(contraida);
});

test('una nota corta no muestra "Ver más"', async ({ page }) => {
    const datos = crearDatos();
    datos.semanas[2].notas = 'Nota breve';
    await abrir(page, 'profesores', datos);
    await expect(page.locator('#btnVerMasNotas')).toBeHidden();
});

test.describe('Uso con teclado', () => {
    test('un bloque libre se abre con Enter, y al cancelar el foco vuelve a él', async ({ page }) => {
        await abrir(page, 'profesores');
        const bloque = page.locator('.bloque-libre:not(.pasado)').first();
        await bloque.focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('#modalRegistro')).toBeVisible();
        await expect(page.locator('#inputCurso')).toBeFocused();
        await page.click('#modalRegistro .btn-secondary');
        await expect(bloque).toBeFocused();
    });

    test('cada bloque se describe con día, hora y estado para lectores de pantalla', async ({ page }) => {
        await abrir(page, 'admin');
        await expect(page.locator(`${CELDA_MARTES_BLOQUE_2} button`)).toHaveAttribute('aria-label',
            'Editar reserva: Martes 30/06, bloque 2, 08:30 - 09:15, 5° Básico A, Ana Pérez');
    });
});

test.describe('Administrador en el celular', () => {
    test.use({ viewport: CELULAR });

    test('"Más opciones" reúne las exportaciones y el informe, y se cierra al elegir', async ({ page }) => {
        await abrir(page, 'admin');
        const informe = page.locator('button:has-text("Informe de Uso")');
        await expect(informe).toBeHidden();
        await page.click('#btnMasOpciones');
        await expect(page.locator('.acciones-extra button:visible')).toHaveText(['Exportar CSV', 'Exportar PDF', 'Informe de Uso']);
        await informe.click();
        await expect(page.locator('#modalInforme')).toBeVisible();
        await expect(page.locator('#accionesExtra')).toBeHidden();
    });

    test('"Liberar bloque" queda debajo de "Guardar", no al lado', async ({ page }) => {
        await abrir(page, 'admin');
        await page.locator('.tarjeta-bloque.ocupado').first().click();
        const guardar = await page.locator('#formRegistro button[type="submit"]').boundingBox();
        const liberar = await page.locator('#btnLiberar').boundingBox();
        expect(liberar.y).toBeGreaterThan(guardar.y + guardar.height);
    });
});
