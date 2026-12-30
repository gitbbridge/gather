import { HelpPolicyLayout } from '@/components/help-policy-layout';
import { runSheetHelp } from '@/lib/help-content';

export const metadata = { title: 'Organizer Guide | Gather' };
export default function OrganizerGuidePage() { return <HelpPolicyLayout active="/help/organizers" title="Organizer Guide" lede="Set up an online or mobile silent auction one focused step at a time.">
  <h2>Five steps to an auction</h2><ol><li><strong>Organization:</strong> Enter the nonprofit name and primary contact.</li><li><strong>Auction details:</strong> Name the fundraiser, choose its shareable link, and set bidding dates.</li><li><strong>Add items:</strong> Add descriptions, photos, donor details, fair market values, and optional Give Holidays packages.</li><li><strong>Payments & delivery:</strong> Connect Stripe and confirm pickup, shipping, and bidder requirements. Gather charges no platform fee.</li><li><strong>Review & launch:</strong> Preview the auction and publish when every required detail is ready.</li></ol>
  <h2>During the auction</h2><p>Monitor bids and items through the organizer dashboard. Qualifying activity near closing can extend an item by two minutes to discourage bid sniping.</p>
  <h2>When bidding ends</h2><p>Review winners, create combined invoices, track payments, and coordinate item pickup. A Give Holidays fulfillment record begins only after the winning bidder pays.</p>
  <h2>Before you publish</h2><p>Confirm dates, item descriptions, pickup or shipping terms, and any restrictions for donated goods or experiences.</p>
  <section id="event-run-sheet" className="scroll-mt-8"><h2>Your event run sheet</h2><p>Use the information icons on the Event day screen for a short explanation. Select an icon for instructions, or choose Help with this page for the complete guide.</p>{Object.entries(runSheetHelp).map(([id, topic]) => <section key={id} id={`run-sheet-${id}`} className="scroll-mt-8"><h3>{topic.title}</h3><p>{topic.summary}</p><ol>{topic.instructions.map(step => <li key={step}>{step}</li>)}</ol>{'example' in topic && <p><strong>Example: </strong>{topic.example}</p>}</section>)}</section>
  </HelpPolicyLayout>; }
