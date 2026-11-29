export const ljAccountingEmail = "accounting@ljfacilitysvcs.com";

export function isLjRecipient(email: string) {
  return email.trim().toLowerCase().endsWith("@ljfacilitysvcs.com");
}

export function isLjContractor(name: string, email: string | null) {
  return (email != null && isLjRecipient(email)) || /^lj facility services(?:,? llc)?$/i.test(name.trim());
}
