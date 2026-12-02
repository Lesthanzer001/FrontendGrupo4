import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { catchError, forkJoin, of } from 'rxjs';
import { IG_API_URL } from '../ig-config';
import { IgDatosService } from '../ig-datos';
import { IgProgreso, IgResultado, IgUsuario } from '../ig-modelos';
import { IgIconoComponente } from '../ig-icono-componente/ig-icono-componente';

@Component({
  selector: 'app-ig-admin-resumen',
  imports: [IgIconoComponente],
  templateUrl: './ig-admin-resumen-componente.html',
  styleUrl: './ig-admin-resumen-componente.css'
})
export class IgAdminResumenComponente {
  iDatos = inject(IgDatosService);
  private iHttp = inject(HttpClient);
  private iRouter = inject(Router);

  private iUsuarios = signal<IgUsuario[]>([]);
  private iProgresos = signal<IgProgreso[]>([]);
  private iResultados = signal<IgResultado[]>([]);
  iCargando = signal(true);
  iFallo = signal(false);

  constructor() {
    const lista = <T>(ruta: string) =>
      this.iHttp.get<T[]>(`${IG_API_URL}${ruta}`).pipe(
        catchError(() => {
          this.iFallo.set(true);
          return of([] as T[]);
        })
      );
    forkJoin({
      usuarios: lista<IgUsuario>('/api/usuarios'),
      progresos: lista<IgProgreso>('/api/progreso-lecciones'),
      resultados: lista<IgResultado>('/api/resultados-evaluacion')
    }).subscribe((r) => {
      this.iUsuarios.set(r.usuarios);
      this.iProgresos.set(r.progresos);
      this.iResultados.set(r.resultados);
      this.iCargando.set(false);
    });
  }

  private iEstudiantes = computed(() => this.iUsuarios().filter((u) => !/ADMIN/i.test(u.rol?.nombre ?? '')));

  iKpis = computed(() => {
    const hechos = this.iResultados().filter((r) => r.estado === 'COMPLETADA');
    const aprobados = hechos.filter((r) => r.aprobada).length;
    return [
      { icono: 'usuario', tono: 'verde', valor: `${this.iEstudiantes().length}`, etiqueta: 'Estudiantes' },
      { icono: 'libro', tono: 'naranja', valor: `${this.iDatos.iLecciones().length}`, etiqueta: 'Lecciones publicadas' },
      { icono: 'evaluacion', tono: 'azul', valor: `${this.iDatos.iEvaluaciones().length}`, etiqueta: 'Evaluaciones publicadas' },
      { icono: 'grafico', tono: 'verde', valor: hechos.length ? `${Math.round((aprobados * 100) / hechos.length)}%` : '-', etiqueta: `Aprobación (${hechos.length} intentos)` }
    ];
  });

  iFilas = computed(() => {
    const totalLecciones = this.iDatos.iLecciones().length;
    const totalEvaluaciones = this.iDatos.iEvaluaciones().length;
    return this.iEstudiantes().map((u) => {
      const completadas = new Set(
        this.iProgresos().filter((p) => p.usuarioId === u.id && p.estado === 'COMPLETADA').map((p) => p.leccionId)
      ).size;
      const ultimos = new Map<number, IgResultado>();
      for (const r of this.iResultados()) {
        if (r.usuarioId !== u.id || r.estado !== 'COMPLETADA') continue;
        const previo = ultimos.get(r.evaluacionId);
        if (!previo || (r.id ?? 0) > (previo.id ?? 0)) ultimos.set(r.evaluacionId, r);
      }
      const hechas = [...ultimos.values()];
      return {
        id: u.id,
        nombre: `${u.nombres} ${u.apellidos}`.trim(),
        correo: u.correo,
        completadas,
        totalLecciones,
        pct: totalLecciones ? Math.round((completadas * 100) / totalLecciones) : 0,
        aprobadas: hechas.filter((r) => r.aprobada).length,
        totalEvaluaciones,
        promedio: hechas.length ? Math.round(hechas.reduce((s, r) => s + Number(r.puntajePorcentaje ?? 0), 0) / hechas.length) : null
      };
    });
  });

  iVerReporte(id: number): void {
    this.iRouter.navigate(['/grupo4/reportes'], { queryParams: { estudiante: id } });
  }

  iIrAdministracion(): void {
    this.iRouter.navigate(['/grupo4/administracion']);
  }
}
