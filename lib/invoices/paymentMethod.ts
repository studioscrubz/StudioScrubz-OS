export function requiresZelle(invoice:{client_name?:string|null; terms?:string|null; customer_notes?:string|null}) {
  return /\bbrava\b/i.test(invoice.client_name ?? "") ||
    /\b(?:zelle(?:\s+only|, unless previously agreed upon)|only\s+(?:via\s+|by\s+)?zelle)\b/i.test(
      [invoice.terms,invoice.customer_notes].join(" "));
}
