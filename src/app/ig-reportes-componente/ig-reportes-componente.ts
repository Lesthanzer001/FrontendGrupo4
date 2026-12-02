import { Component, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { catchError, forkJoin, of } from 'rxjs';
import { IgDatosService } from '../ig-datos';
import { IgAuthService } from '../ig-auth';
import { IG_API_URL, IG_NOTA_MINIMA } from '../ig-config';
import { IgProgreso, IgResultado, IgUsuario } from '../ig-modelos';
import { igFormatoTiempo } from '../ig-utiles';
import { IgFiltrosComponente } from '../ig-filtros-componente/ig-filtros-componente';
import { IgIconoComponente } from '../ig-icono-componente/ig-icono-componente';

const ANCHO = 560;
const ALTO = 240;
const ANCHO_LINEA = 800;
const MARGEN = { izq: 40, der: 16, arr: 16, aba: 34 };
const CIRCUNFERENCIA = 263.9;

@Component({
  selector: 'app-ig-reportes-componente',
  imports: [IgFiltrosComponente, IgIconoComponente],
  templateUrl: './ig-reportes-componente.html',
  styleUrl: './ig-reportes-componente.css'
})
export class IgReportesComponente implements OnDestroy {
  iDatos = inject(IgDatosService);
  private iAuth = inject(IgAuthService);
  private iHttp = inject(HttpClient);
  private iRuta = inject(ActivatedRoute);

  iEsAdmin = computed(() => this.iAuth.iTipo() === 'administrador');
  iEstudiantes = signal<IgUsuario[]>([]);
  iEstudianteSel = signal<number | null>(null);
  private iPeticion = 0;

  iNombreVisto = computed(() => {
    if (!this.iEsAdmin()) {
      const s = this.iAuth.iSesion();
      return s?.nombre || s?.correo || '-';
    }
    const u = this.iEstudiantes().find((e) => e.id === this.iEstudianteSel());
    return u ? `${u.nombres} ${u.apellidos}`.trim() : '-';
  });

  iGenerando = signal(false);
  iErrorPdf = signal<string | null>(null);

  readonly iAncho = ANCHO;
  readonly iAnchoLinea = ANCHO_LINEA;
  readonly iAlto = ALTO;
  readonly iNotaMinima = IG_NOTA_MINIMA;
  readonly iEjeY = [0, 25, 50, 75, 100];

  constructor() {
    if (!this.iEsAdmin()) return;
    this.iHttp
      .get<IgUsuario[]>(`${IG_API_URL}/api/usuarios`)
      .pipe(catchError(() => of([] as IgUsuario[])))
      .subscribe((lista) => {
        const estudiantes = lista.filter((u) => !/ADMIN/i.test(u.rol?.nombre ?? ''));
        this.iEstudiantes.set(estudiantes);
        const pedido = Number(this.iRuta.snapshot.queryParamMap.get('estudiante'));
        this.iEstudianteSel.set(estudiantes.find((e) => e.id === pedido)?.id ?? estudiantes[0]?.id ?? null);
      });
    effect(() => {
      const id = this.iEstudianteSel();
      if (id === null || this.iDatos.iCargando()) return;
      untracked(() => this.iCargarEstudiante(id));
    });
  }

  iElegirEstudiante(valor: string): void {
    this.iEstudianteSel.set(Number(valor));
  }

  private iCargarEstudiante(id: number): void {
    const n = ++this.iPeticion;
    forkJoin({
      progresos: this.iHttp.get<IgProgreso[]>(`${IG_API_URL}/api/progreso-lecciones/usuario/${id}`).pipe(catchError(() => of([] as IgProgreso[]))),
      resultados: this.iHttp.get<IgResultado[]>(`${IG_API_URL}/api/resultados-evaluacion/usuario/${id}`).pipe(catchError(() => of([] as IgResultado[])))
    }).subscribe((r) => {
      if (n !== this.iPeticion) return;
      this.iDatos.iProgresos.set(r.progresos);
      this.iDatos.iResultados.set(r.resultados);
    });
  }

  ngOnDestroy(): void {
    if (!this.iEsAdmin()) return;
    this.iPeticion++;
    this.iDatos.iReintentar();
  }

  iIdiomaNombre = computed(() => this.iDatos.iIdiomas().find((i) => i.id === this.iDatos.iIdiomaSel())?.nombre ?? '');
  iNivelNombre = computed(() => this.iDatos.iNiveles().find((n) => n.id === this.iDatos.iNivelSel())?.nombre ?? '');
  iTiempo = computed(() => igFormatoTiempo(this.iDatos.iResumen().tiempoMin));

  private iY(valor: number): number {
    return MARGEN.arr + (ALTO - MARGEN.arr - MARGEN.aba) * (1 - Math.min(Math.max(valor, 0), 100) / 100);
  }
  iYEje(valor: number): number {
    return this.iY(valor);
  }
  iYNota = computed(() => this.iY(IG_NOTA_MINIMA));
  readonly iXIni = MARGEN.izq;
  readonly iXFin = ANCHO - MARGEN.der;
  readonly iXFinLinea = ANCHO_LINEA - MARGEN.der;

  iEstadoLecciones = computed(() => {
    const ls = this.iDatos.iLeccionesSel();
    const conteo = { completada: 0, en_progreso: 0, pendiente: 0 };
    for (const l of ls) {
      const estado = this.iDatos.iEstadoDe(l);
      if (estado === 'completada') conteo.completada++;
      else if (estado === 'en_progreso') conteo.en_progreso++;
      else conteo.pendiente++;
    }
    const total = ls.length || 1;
    const partes = [
      { texto: 'Completadas', cantidad: conteo.completada, color: 'var(--verde-principal)' },
      { texto: 'En progreso', cantidad: conteo.en_progreso, color: '#1d4ed8' },
      { texto: 'Pendientes', cantidad: conteo.pendiente, color: '#cbd5e1' }
    ];
    let acumulado = 0;
    return partes.map((p) => {
      const largo = (p.cantidad / total) * CIRCUNFERENCIA;
      const segmento = { ...p, dash: `${largo} ${CIRCUNFERENCIA}`, offset: -acumulado };
      acumulado += largo;
      return segmento;
    });
  });
  iTotalLecciones = computed(() => this.iDatos.iLeccionesSel().length);

  iBarras = computed(() => {
    const evals = this.iDatos.iEvaluacionesSel();
    const area = ANCHO - MARGEN.izq - MARGEN.der;
    const paso = area / Math.max(evals.length, 1);
    const ancho = Math.min(paso * 0.6, 36);
    const base = this.iY(0);
    return evals.map((e, i) => {
      const r = this.iDatos.iResultadoDe(e);
      const puntaje = r ? Number(r.puntajePorcentaje ?? 0) : 0;
      const alto = Math.max(base - this.iY(puntaje), 4);
      return {
        etiqueta: `L${e.leccion?.orden ?? i + 1}`,
        titulo: `${e.titulo}: ${r ? puntaje + '%' : 'sin resolver'}`,
        valor: r ? `${puntaje}%` : '-',
        x: MARGEN.izq + paso * i + (paso - ancho) / 2,
        y: base - alto,
        yValor: base - alto - 6,
        ancho,
        alto,
        xTexto: MARGEN.izq + paso * i + paso / 2,
        aprobada: r?.aprobada === true,
        resuelta: !!r
      };
    });
  });

  iIntentos = computed(() => {
    const ids = new Set(this.iDatos.iEvaluacionesSel().map((e) => e.id));
    const lista = this.iDatos
      .iResultados()
      .filter((r) => ids.has(r.evaluacionId) && r.estado === 'COMPLETADA')
      .sort((a, b) => (a.fecha ?? '').localeCompare(b.fecha ?? '') || (a.id ?? 0) - (b.id ?? 0));
    const area = ANCHO_LINEA - MARGEN.izq - MARGEN.der;
    const paso = lista.length > 1 ? area / (lista.length - 1) : 0;
    const puntos = lista.map((r, i) => {
      const puntaje = Number(r.puntajePorcentaje ?? 0);
      return {
        n: i + 1,
        puntaje,
        aprobada: r.aprobada === true,
        x: lista.length > 1 ? MARGEN.izq + paso * i : MARGEN.izq + area / 2,
        y: this.iY(puntaje)
      };
    });
    return { puntos, linea: puntos.map((p) => `${p.x},${p.y}`).join(' ') };
  });

  private iFilasLecciones = computed(() =>
    this.iDatos.iLeccionesSel().map((l, i) => {
      const estado = this.iDatos.iEstadoDe(l);
      const texto = estado === 'completada' ? 'Completada' : estado === 'en_progreso' ? 'En progreso' : estado === 'bloqueada' ? 'Bloqueada' : 'Pendiente';
      return { titulo: `${l.orden ?? i + 1}. ${l.titulo}`, pct: this.iDatos.iPorcentajeDe(l), estado: texto };
    })
  );

  private iFilasEvaluaciones = computed(() =>
    this.iDatos.iEvaluacionesSel().map((e) => {
      const r = this.iDatos.iResultadoDe(e);
      return {
        titulo: e.titulo,
        puntaje: r ? Number(r.puntajePorcentaje ?? 0) : null,
        aciertos: r ? `${r.respuestasCorrectas ?? 0}/${r.totalPreguntas ?? 0}` : '-',
        estado: !r ? 'Pendiente' : r.aprobada ? 'Aprobada' : 'No aprobada'
      };
    })
  );

  async iDescargarPdf(): Promise<void> {
    if (this.iGenerando()) return;
    this.iGenerando.set(true);
    this.iErrorPdf.set(null);
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      const resumen = this.iDatos.iResumen();
      const margen = 14;
      let y = 20;

      const salto = (alto: number): void => {
        if (y + alto > 280) {
          doc.addPage();
          y = 20;
        }
      };
      const texto = (t: string, x: number, tamano = 11, negrita = false): void => {
        doc.setFont('helvetica', negrita ? 'bold' : 'normal');
        doc.setFontSize(tamano);
        doc.text(t, x, y);
      };

      doc.setTextColor(27, 94, 32);
      texto('INDILINGUA', margen, 20, true);
      doc.setTextColor(31, 41, 55);
      y += 8;
      texto('Reporte de progreso de aprendizaje', margen, 13);
      y += 7;
      doc.setTextColor(107, 114, 128);
      texto(`Estudiante: ${this.iNombreVisto()}`, margen, 10);
      y += 5;
      texto(`Idioma: ${this.iIdiomaNombre()}   Nivel: ${this.iNivelNombre()}   Fecha: ${new Date().toLocaleDateString('es-PE')}`, margen, 10);
      y += 4;
      doc.setDrawColor(209, 213, 219);
      doc.line(margen, y, 196, y);
      y += 9;
      doc.setTextColor(31, 41, 55);

      texto('Resumen', margen, 13, true);
      y += 7;
      const resumenLineas = [
        `Lecciones completadas: ${resumen.completadas} de ${resumen.totalLecciones} (${resumen.pctLecciones}%)`,
        `Evaluaciones aprobadas: ${resumen.aprobadas} de ${resumen.totalEvaluaciones}`,
        `Promedio de evaluaciones: ${resumen.promedio}%`,
        `Tiempo de estudio: ${this.iTiempo()}`
      ];
      for (const linea of resumenLineas) {
        texto(linea, margen + 2, 11);
        y += 6;
      }
      y += 4;

      const evals = this.iFilasEvaluaciones();
      salto(70);
      texto('Puntaje por evaluación', margen, 13, true);
      y += 6;
      const baseY = y + 46;
      const areaAncho = 182;
      doc.setDrawColor(209, 213, 219);
      doc.line(margen, baseY, margen + areaAncho, baseY);
      const yNota = baseY - (IG_NOTA_MINIMA / 100) * 42;
      doc.setDrawColor(185, 28, 28);
      doc.setLineDashPattern([1.5, 1.5], 0);
      doc.line(margen, yNota, margen + areaAncho, yNota);
      doc.setLineDashPattern([], 0);
      doc.setFontSize(8);
      doc.setTextColor(185, 28, 28);
      doc.text(`Mínimo ${IG_NOTA_MINIMA}%`, margen + areaAncho - 22, yNota - 1);
      doc.setTextColor(31, 41, 55);
      const paso = areaAncho / Math.max(evals.length, 1);
      const anchoBarra = Math.min(paso * 0.6, 18);
      evals.forEach((e, i) => {
        const alto = ((e.puntaje ?? 0) / 100) * 42;
        const x = margen + paso * i + (paso - anchoBarra) / 2;
        if (e.estado === 'Aprobada') doc.setFillColor(46, 112, 50);
        else if (e.puntaje !== null) doc.setFillColor(255, 107, 0);
        else doc.setFillColor(203, 213, 225);
        if (alto > 0) doc.rect(x, baseY - alto, anchoBarra, alto, 'F');
        doc.setFontSize(8);
        doc.text(`${e.puntaje ?? 0}%`, x + anchoBarra / 2, baseY - alto - 1.5, { align: 'center' });
        doc.text(`E${i + 1}`, x + anchoBarra / 2, baseY + 4, { align: 'center' });
      });
      y = baseY + 12;

      salto(20);
      texto('Progreso por lecciones', margen, 13, true);
      y += 7;
      doc.setFillColor(245, 246, 248);
      doc.rect(margen, y - 4.5, 182, 7, 'F');
      texto('Lección', margen + 2, 10, true);
      texto('Avance', margen + 130, 10, true);
      texto('Estado', margen + 154, 10, true);
      y += 7;
      for (const l of this.iFilasLecciones()) {
        salto(8);
        texto(l.titulo.length > 62 ? l.titulo.slice(0, 59) + '...' : l.titulo, margen + 2, 10);
        texto(`${l.pct}%`, margen + 130, 10);
        texto(l.estado, margen + 154, 10);
        y += 6.5;
      }
      if (!this.iFilasLecciones().length) {
        texto('No hay lecciones en este nivel.', margen + 2, 10);
        y += 6.5;
      }
      y += 6;

      salto(20);
      texto('Resultados de evaluaciones', margen, 13, true);
      y += 7;
      doc.setFillColor(245, 246, 248);
      doc.rect(margen, y - 4.5, 182, 7, 'F');
      texto('Evaluación', margen + 2, 10, true);
      texto('Aciertos', margen + 110, 10, true);
      texto('Puntaje', margen + 132, 10, true);
      texto('Resultado', margen + 154, 10, true);
      y += 7;
      evals.forEach((e, i) => {
        salto(8);
        const nombre = `E${i + 1}. ${e.titulo}`;
        texto(nombre.length > 54 ? nombre.slice(0, 51) + '...' : nombre, margen + 2, 10);
        texto(e.aciertos, margen + 110, 10);
        texto(e.puntaje === null ? '-' : `${e.puntaje}%`, margen + 132, 10);
        texto(e.estado, margen + 154, 10);
        y += 6.5;
      });
      if (!evals.length) {
        texto('No hay evaluaciones en este nivel.', margen + 2, 10);
        y += 6.5;
      }

      const limpio = `${this.iIdiomaNombre()}-${this.iNivelNombre()}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-');
      doc.save(`reporte-indilingua-${limpio}.pdf`);
    } catch {
      this.iErrorPdf.set('No se pudo generar el PDF. Inténtalo de nuevo.');
    } finally {
      this.iGenerando.set(false);
    }
  }
}
