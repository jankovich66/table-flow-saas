import { HttpErrorResponse } from '@angular/common/http';

export function errorStatus(error: unknown): number | null {
  return error instanceof HttpErrorResponse ? error.status : null;
}

/** Poruka za korisnika; NestJS `message` je string ili lista stringova. */
export function errorMessage(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) {
    return 'Došlo je do neočekivane greške. Pokušaj ponovo.';
  }
  if (error.status === 0) {
    return 'Server nije dostupan. Proveri vezu i pokušaj ponovo.';
  }
  const body: unknown = error.error;
  if (error.status < 500 && typeof body === 'object' && body !== null && 'message' in body) {
    const { message } = body;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) return message.join('. ');
  }
  return 'Server trenutno ne može da obradi zahtev. Pokušaj ponovo.';
}
