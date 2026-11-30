export const PAYMENT_AGREEMENT_VERSION="2026-11-30-v1";
export function paymentAgreementTerms(company:string,days:number){
return `STUDIOSCRUBZ — MASTER SUBCONTRACTOR SERVICE AGREEMENT / PAYMENT PROTECTION ADDENDUM
Contracting company: ${company}
Service provider: StudioScrubz
Version: ${PAYMENT_AGREEMENT_VERSION}

1. Scope and acceptance. Each assignment requires mutual written acceptance of scope, schedule and compensation. Vendor participation does not require acceptance of additional assignments. StudioScrubz provides trained personnel and agreed equipment, complies with applicable laws and site requirements, and maintains required insurance. Each party remains responsible for its personnel and obligations.

2. Payment. For new assignments, payment is due within ${days} calendar days after verified completion and receipt of a proper invoice and required documentation. Existing accepted work retains its agreed payment terms. Verification must not be unreasonably withheld or delayed. Payment is not contingent on receipt of payment from the contracting company's customers. No unilateral changes to rates, scope or payment terms.

3. Disputes. Give written notice of specific invoice disputes within seven calendar days after receipt. Undisputed amounts remain payable on time. No deductions or offsets except those expressly agreed in writing or required by law.

4. Credit hold. StudioScrubz may decline new assignments while undisputed invoices are overdue.

5. Suspension. After written notice of delinquency and seven calendar days to cure an undisputed payment default, StudioScrubz may suspend covered services, including recurring services and accepted assignments, subject to applicable law. A properly exercised suspension under this agreement is not abandonment or unauthorized cancellation; missed-service credits and penalties do not apply solely because of authorized suspension. Unperformed services will not be billed. Coordinate safe access and transition.

6. Reinstatement. Resumption requires receipt of overdue undisputed payments and mutual written scheduling confirmation.

7. Termination. Either party may terminate the ongoing relationship with fourteen calendar days' written notice. StudioScrubz may terminate following an uncured material payment default under section 5. Accrued payment rights survive. Coordinate keys, access and transition.

8. Existing work. This agreement takes effect upon both parties' acceptance and governs future performance and payment protection for covered existing work; it does not retroactively change earned compensation, due dates or completed services. Existing work orders otherwise remain intact.

9. Confidentiality and safety. Protect client access information and confidential records; promptly report incidents, damage and access issues. Follow applicable safety requirements.

10. Precedence. This agreement controls conflicts concerning payment, credit holds, suspension and termination, unless both parties later agree otherwise in writing. California law governs. Amendments require mutual written acceptance.

11. Electronic acceptance. Each signer confirms authority to bind their party, consents to electronic records and signatures, and intends their typed name and affirmative acceptance to constitute their signature. Both parties may retain a copy. Effective on the date of the second signature.`;
}
