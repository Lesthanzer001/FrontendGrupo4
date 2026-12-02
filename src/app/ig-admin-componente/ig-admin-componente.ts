import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { concatMap, forkJoin, from, of, toArray } from 'rxjs';
import { IG_API_URL } from '../ig-config';
import { IgDatosService } from '../ig-datos';
import { IgIconoComponente } from '../ig-icono-componente/ig-icono-componente';

type IgSeccionAdmin = 'leccion' | 'evaluacion';

interface IgOpcionForm {
  texto: string;
}

interface IgPreguntaForm {
  enunciado: string;
  opciones: IgOpcionForm[];
  correcta: number;
}

const nuevaPregunta = (): IgPreguntaForm => ({
  enunciado: '',
  opciones: [{ texto: '' }, { texto: '' }, { texto: '' }],
  correcta: 0
});

@Component({
  selector: 'app-ig-admin-componente',
  imports: [FormsModule, IgIconoComponente],
  templateUrl: './ig-admin-componente.html',
  styleUrl: './ig-admin-componente.css'
})
export class IgAdminComponente {
  iDatos = inject(IgDatosService);
  private iHttp = inject(HttpClient);

  iSeccion = signal<IgSeccionAdmin>('leccion');
  iSecciones: { id: IgSeccionAdmin; texto: string }[] = [
    { id: 'leccion', texto: 'Nueva lección' },
    { id: 'evaluacion', texto: 'Nueva evaluación' }
  ];
  iTipos = [
    { id: 'video', texto: 'Video' },
    { id: 'audio', texto: 'Audio' },
    { id: 'texto', texto: 'Lectura' },
    { id: 'interactivo', texto: 'Interactivo' }
  ];

  iEnviando = signal(false);
  iMensaje = signal<{ tipo: 'ok' | 'error'; texto: string } | null>(null);

  iLe = {
    idiomaId: null as number | null,
    nivelId: null as number | null,
    titulo: '',
    descripcion: '',
    tipo: 'video',
    url: '',
    duracion: 10 as number | null,
    orden: 1 as number | null
  };

  iEv = {
    leccionId: null as number | null,
    titulo: '',
    duracion: 5 as number | null
  };
  iPreguntas: IgPreguntaForm[] = [nuevaPregunta()];

  iLeccionesOpc = computed(() => {
    const conEvaluacion = new Set(this.iDatos.iEvaluaciones().map((e) => e.leccion?.id));
    return this.iDatos.iLeccionesOrdenadas().map((l) => ({
      id: l.id,
      texto: `${l.idioma?.nombre} · ${l.nivel?.nombre} · ${l.orden}. ${l.titulo}${conEvaluacion.has(l.id) ? ' (ya tiene evaluación)' : ''}`
    }));
  });

  constructor() {
    effect(() => {
      const idiomas = this.iDatos.iIdiomas();
      const niveles = this.iDatos.iNiveles();
      if (this.iLe.idiomaId === null && idiomas.length) this.iLe.idiomaId = this.iDatos.iIdiomaSel() ?? idiomas[0].id;
      if (this.iLe.nivelId === null && niveles.length) this.iLe.nivelId = this.iDatos.iNivelSel() ?? niveles[0].id;
      if (this.iLe.idiomaId !== null && this.iLe.nivelId !== null) this.iSugerirOrden();
    });
  }

  iCambiar(seccion: IgSeccionAdmin): void {
    this.iSeccion.set(seccion);
    this.iMensaje.set(null);
  }

  iSugerirOrden(): void {
    const mismas = this.iDatos
      .iLecciones()
      .filter((l) => l.idioma?.id === this.iLe.idiomaId && l.nivel?.id === this.iLe.nivelId);
    this.iLe.orden = mismas.reduce((m, l) => Math.max(m, l.orden ?? 0), 0) + 1;
  }

  iGuardarLeccion(): void {
    const f = this.iLe;
    if (f.idiomaId === null || f.nivelId === null || !f.titulo.trim()) {
      this.iMensaje.set({ tipo: 'error', texto: 'Elige el idioma y el nivel, y escribe el título de la lección.' });
      return;
    }
    this.iEnviando.set(true);
    this.iMensaje.set(null);
    const cuerpo = {
      idiomaId: f.idiomaId,
      nivelId: f.nivelId,
      titulo: f.titulo.trim(),
      descripcion: f.descripcion.trim() || null,
      tipoContenido: f.tipo,
      urlContenido: f.url.trim() || null,
      duracionMin: f.duracion ?? null,
      orden: f.orden ?? 1
    };
    this.iHttp.post(`${IG_API_URL}/api/lecciones`, cuerpo).subscribe({
      next: () => {
        this.iMensaje.set({ tipo: 'ok', texto: `Lección «${cuerpo.titulo}» creada. Ya aparece en Lecciones.` });
        f.titulo = '';
        f.descripcion = '';
        f.url = '';
        this.iDatos.iReintentar();
        this.iEnviando.set(false);
      },
      error: (e) => this.iFalla(e, 'No se pudo crear la lección.')
    });
  }

  iAgregarPregunta(): void {
    this.iPreguntas.push(nuevaPregunta());
  }

  iQuitarPregunta(n: number): void {
    if (this.iPreguntas.length > 1) this.iPreguntas.splice(n, 1);
  }

  iAgregarOpcion(p: IgPreguntaForm): void {
    if (p.opciones.length < 4) p.opciones.push({ texto: '' });
  }

  iQuitarOpcion(p: IgPreguntaForm, k: number): void {
    if (p.opciones.length <= 2) return;
    p.opciones.splice(k, 1);
    if (p.correcta >= p.opciones.length) p.correcta = 0;
    else if (p.correcta > k) p.correcta--;
  }

  private iValidarEvaluacion(): string | null {
    if (this.iEv.leccionId === null) return 'Elige la lección a la que pertenece la evaluación.';
    if (!this.iEv.titulo.trim()) return 'Escribe el título de la evaluación.';
    for (let n = 0; n < this.iPreguntas.length; n++) {
      const p = this.iPreguntas[n];
      if (!p.enunciado.trim()) return `Escribe el enunciado de la pregunta ${n + 1}.`;
      const llenas = p.opciones.filter((o) => o.texto.trim());
      if (llenas.length < 2 || llenas.length !== p.opciones.length) return `La pregunta ${n + 1} necesita al menos 2 opciones y ninguna vacía.`;
      if (!p.opciones[p.correcta]?.texto.trim()) return `Marca la opción correcta de la pregunta ${n + 1}.`;
    }
    return null;
  }

  iGuardarEvaluacion(): void {
    const error = this.iValidarEvaluacion();
    if (error) {
      this.iMensaje.set({ tipo: 'error', texto: error });
      return;
    }
    this.iEnviando.set(true);
    this.iMensaje.set(null);
    const titulo = this.iEv.titulo.trim();
    const preguntas = this.iPreguntas.map((p) => ({
      enunciado: p.enunciado.trim(),
      opciones: p.opciones.map((o, k) => ({ texto: o.texto.trim(), correcta: k === p.correcta }))
    }));

    this.iHttp
      .post<{ id: number }>(`${IG_API_URL}/api/evaluaciones`, {
        leccionId: this.iEv.leccionId,
        titulo,
        cantidadPreguntas: preguntas.length,
        duracionMin: this.iEv.duracion ?? 5
      })
      .pipe(
        concatMap((ev) =>
          from(preguntas).pipe(
            concatMap((p) =>
              this.iHttp
                .post<{ id: number }>(`${IG_API_URL}/api/preguntas-evaluacion`, {
                  evaluacionId: ev.id,
                  enunciado: p.enunciado,
                  tipo: 'opcion_multiple',
                  respuestaCorrecta: p.opciones.find((o) => o.correcta)?.texto ?? ''
                })
                .pipe(
                  concatMap((pr) =>
                    forkJoin(
                      p.opciones.map((o) =>
                        this.iHttp.post(`${IG_API_URL}/api/opciones-pregunta`, {
                          preguntaId: pr.id,
                          textoOpcion: o.texto,
                          esCorrecta: o.correcta
                        })
                      )
                    )
                  )
                )
            ),
            toArray()
          )
        )
      )
      .subscribe({
        next: () => {
          this.iMensaje.set({ tipo: 'ok', texto: `Evaluación «${titulo}» creada con ${preguntas.length} ${preguntas.length === 1 ? 'pregunta' : 'preguntas'}. Ya aparece en Evaluaciones.` });
          this.iEv.titulo = '';
          this.iPreguntas = [nuevaPregunta()];
          this.iDatos.iReintentar();
          this.iEnviando.set(false);
        },
        error: (e) => this.iFalla(e, 'No se pudo crear la evaluación completa. Revisa en Evaluaciones qué se alcanzó a guardar.')
      });
  }

  private iFalla(e: { error?: { mensaje?: string } }, texto: string): void {
    this.iMensaje.set({ tipo: 'error', texto: e?.error?.mensaje ? `${texto} (${e.error.mensaje})` : texto });
    this.iEnviando.set(false);
  }
}
