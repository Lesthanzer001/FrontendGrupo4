import { Component, computed, inject, signal } from '@angular/core';
import { IgDatosService } from '../ig-datos';
import { IgResultado } from '../ig-modelos';
import { igNormalizar } from '../ig-utiles';
import { IgFiltrosComponente } from '../ig-filtros-componente/ig-filtros-componente';
import { IgIconoComponente } from '../ig-icono-componente/ig-icono-componente';

type IgPestanaHist = 'todos' | 'aprobados' | 'no-aprobados';

interface IgFilaHist {
  id: number;
  evaluacion: string;
  leccion: number | null;
  fecha: string;
  aciertos: string;
  puntaje: number;
  aprobada: boolean;
  completada: boolean;
}

@Component({
  selector: 'app-ig-historial-componente',
  imports: [IgFiltrosComponente, IgIconoComponente],
  templateUrl: './ig-historial-componente.html',
  styleUrl: './ig-historial-componente.css'
})
export class IgHistorialComponente {
  iDatos = inject(IgDatosService);

  iPestana = signal<IgPestanaHist>('todos');
  iBusqueda = signal('');
  iPestanas: { id: IgPestanaHist; texto: string }[] = [
    { id: 'todos', texto: 'Todos' },
    { id: 'aprobados', texto: 'Aprobados' },
    { id: 'no-aprobados', texto: 'No aprobados' }
  ];

  iIdiomaNombre = computed(() => this.iDatos.iIdiomas().find((i) => i.id === this.iDatos.iIdiomaSel())?.nombre ?? '');
  iNivelNombre = computed(() => this.iDatos.iNiveles().find((n) => n.id === this.iDatos.iNivelSel())?.nombre ?? '');

  iFilas = computed<IgFilaHist[]>(() => {
    const evaluaciones = new Map(this.iDatos.iEvaluacionesSel().map((e) => [e.id, e]));
    return this.iDatos
      .iResultados()
      .filter((r) => evaluaciones.has(r.evaluacionId))
      .sort((a, b) => this.iTiempo(b) - this.iTiempo(a) || (b.id ?? 0) - (a.id ?? 0))
      .map((r) => {
        const e = evaluaciones.get(r.evaluacionId)!;
        return {
          id: r.id ?? 0,
          evaluacion: e.titulo,
          leccion: e.leccion?.orden ?? null,
          fecha: this.iFormatoFecha(r.fecha),
          aciertos: `${r.respuestasCorrectas ?? 0}/${r.totalPreguntas ?? 0}`,
          puntaje: Number(r.puntajePorcentaje ?? 0),
          aprobada: r.aprobada === true,
          completada: r.estado === 'COMPLETADA'
        };
      });
  });

  iLista = computed(() => {
    const q = igNormalizar(this.iBusqueda());
    const pestana = this.iPestana();
    return this.iFilas().filter((f) => {
      if (pestana === 'aprobados' && !f.aprobada) return false;
      if (pestana === 'no-aprobados' && f.aprobada) return false;
      return !q || igNormalizar(f.evaluacion).includes(q);
    });
  });

  iResumen = computed(() => {
    const filas = this.iFilas();
    const puntajes = filas.map((f) => f.puntaje);
    return {
      intentos: filas.length,
      aprobados: filas.filter((f) => f.aprobada).length,
      mejor: puntajes.length ? Math.max(...puntajes) : 0,
      promedio: puntajes.length ? Math.round(puntajes.reduce((s, p) => s + p, 0) / puntajes.length) : 0
    };
  });

  iEscribir(ev: Event): void {
    this.iBusqueda.set((ev.target as HTMLInputElement).value);
  }

  private iTiempo(r: IgResultado): number {
    const t = r.fecha ? new Date(r.fecha).getTime() : 0;
    return Number.isNaN(t) ? 0 : t;
  }

  private iFormatoFecha(fecha?: string | null): string {
    if (!fecha) return '-';
    const d = new Date(fecha);
    if (Number.isNaN(d.getTime())) return '-';
    return d.toLocaleString('es-PE', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
}
