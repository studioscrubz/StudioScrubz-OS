import { DocumentBrandFooter, DocumentBrandHeader } from "@/components/branding/DocumentBrand";
import { packetDocuments, packetSections, type PacketDocument } from "@/lib/onboarding/packet";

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
    </section>
    {packetSections.map(section => <section key={section.title}>
      <h3 className="font-bold">{section.title}</h3>
      <ul className="list-disc pl-5">{section.items.map(item => <li key={item}>{item}</li>)}</ul>
    </section>)}
    <DocumentBrandFooter />
  </div>;
}
