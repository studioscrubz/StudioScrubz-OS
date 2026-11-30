import { DocumentBrandFooter, DocumentBrandHeader } from "@/components/branding/DocumentBrand";
import { onboardingReview } from "@/lib/onboarding/review";
import { blankForms, packetDocuments, packetSections, type PacketDocument } from "@/lib/onboarding/packet";

export function NewHirePacket({ position, hourlyRate, minimumShiftHours, documents, downloadBase }: {
  position: string;
  hourlyRate: number;
  minimumShiftHours: number;
  documents: PacketDocument[];
  downloadBase?: string;
}) {
  return <div className="space-y-5">
    <DocumentBrandHeader><h2 className="text-xl font-bold">StudioScrubz New Hire Packet</h2></DocumentBrandHeader>
    <section>
      <h3 className="font-bold">Position overview</h3>
      <p>{position} · ${hourlyRate.toFixed(2)} per hour · Part-time W-2</p>
      <p>Long Beach assignments depend on client bookings and your availability. StudioScrubz provides supplies and equipment and guarantees {minimumShiftHours} paid hours per scheduled shift.</p>
    </section>
    <section>
      <h3 className="font-bold">Your documents</h3>
      {documents.length ? <ul className="list-disc pl-5">
        {documents.map(key => <li key={key}>{downloadBase
          ? <a className="font-semibold underline" href={`${downloadBase}?document=${key}`}>{packetDocuments[key]}</a>
          : packetDocuments[key]}</li>)}
      </ul> : <p>Your hiring manager will provide your employment documents separately.</p>}
      {!documents.includes("handbook") && <p className="mt-2 text-sm text-neutral-600">
        The employee handbook has yet to be added to this packet. Ask your hiring manager for the current copy.
      </p>}
      <h4 className="mt-3 font-semibold">Blank employment forms</h4>
      <ul className="list-disc pl-5">
        {Object.entries(blankForms).map(([file, label]) => <li key={file}>{downloadBase
          ? <a className="font-semibold underline" href={`${downloadBase}?form=${file}`}>{label}</a>
          : label}</li>)}
      </ul>
    </section>
    {packetSections.map(section => <section key={section.title}>
      <h3 className="font-bold">{section.title}</h3>
      <ul className="list-disc pl-5">{section.items.map(item => <li key={item}>{item}</li>)}</ul>
    </section>)}
    <section aria-labelledby="packet-review-heading" className="space-y-3">
      <h3 id="packet-review-heading" className="font-bold">Policies and training to review</h3>
      <p>Read these sections before your supervisor walks you through the procedures during paid orientation.</p>
      {onboardingReview.map(section => <details key={section.title} className="rounded-lg border border-neutral-200 p-3">
        <summary className="cursor-pointer font-semibold">
          {section.title} <span className="text-sm font-normal text-neutral-600">· Version {section.version}</span>
        </summary>
        <div className="mt-3 space-y-3">
          {section.topics.map(topic => <section key={topic.title}>
            <h4 className="font-semibold">{topic.title}</h4>
            <p>{topic.text}</p>
          </section>)}
        </div>
      </details>)}
    </section>
    <DocumentBrandFooter />
  </div>;
}
