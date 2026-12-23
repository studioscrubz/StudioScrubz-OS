export const ljAccountingEmail = "accounting@ljfacilitysvcs.com";

export function isLjRecipient(email: string) {
  return email.trim().toLowerCase().endsWith("@ljfacilitysvcs.com");
}

export function isLjContractor(name: string, email: string | null) {
  return (email != null && isLjRecipient(email)) || /^lj facility services(?:,? llc)?$/i.test(name.trim());
}

export function clientRecipient(department:string, client?: {email:string|null;company_name:string|null}) {
  const email = client?.email?.trim() ?? "";
  if (department === "operations" && email.toLowerCase() === ljAccountingEmail &&
      isLjContractor(client?.company_name ?? "", null)) return "services@ljfacilitysvcs.com";
  return email;
}
