import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { IgAuthService } from './ig-auth';

// Agrega el token JWT a cada petición y, si el servidor responde 401, cierra la sesión.
export const igInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(IgAuthService);
  const router = inject(Router);
  const token = auth.iSesion()?.token;
  const conToken = token && !req.url.includes('/api/auth/') ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(conToken).pipe(
    catchError((e: HttpErrorResponse) => {
      // Solo el 401 (token vencido o inválido) cierra la sesión; un 403 es "sin permiso" y no debe sacar al usuario
      if (conToken !== req && e.status === 401) {
        auth.iCerrarSesion();
        router.navigate(['/grupo4/login'], { queryParams: { expirada: 1 } });
      }
      return throwError(() => e);
    })
  );
};
