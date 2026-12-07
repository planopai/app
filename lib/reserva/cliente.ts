/**
 * lib/reserva/cliente.ts
 *
 * Modo reserva no navegador (07/12/2026).
 * Enquanto o cookie de teste "pai_reserva_simular=1" existir, as telas tratam o
 * servidor principal (HostGator) como fora do ar: leem da reserva (Supabase) e
 * guardam as ações no aparelho, como já fazem sem internet.
 * Sem o cookie, nada muda.
 */
export function modoReservaAtivo(): boolean {
  if (typeof document === "undefined") return false;
  return /(?:^|;\s*)pai_reserva_simular=1(?:;|$)/.test(document.cookie || "");
}
