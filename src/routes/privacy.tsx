import { createFileRoute } from "@tanstack/react-router";
import { business } from "@/content";
import { pageHead } from "@/components/site/seo";

export const Route = createFileRoute("/privacy")({
  head: () =>
    pageHead(
      "Information handling and privacy",
      "How this website handles the information you enter.",
      "/privacy",
    ),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <>
      <section className="bg-ink text-white">
        <div className="wrap py-14 lg:py-20">
          <p className="eyebrow text-teal">Privacy</p>
          <h1 className="h-display mt-4 max-w-3xl">Information handling and privacy.</h1>
          <p className="mt-5 max-w-xl text-lg text-mist">
            A plain explanation of how this demonstration website behaves.
          </p>
        </div>
      </section>
      <section className="bg-paper section-y">
        <div className="wrap max-w-3xl space-y-8 text-lg text-slate/85 [&_h2]:text-[2rem] [&_h2]:font-bold [&_h2]:text-ink">
          <div>
            <h2>Quote requests</h2>
            <p className="mt-3">
              The quote form asks for your first name, phone number, email address, vehicle details,
              city or ZIP code and, optionally, a preferred appointment date and time.
            </p>
            <p className="mt-3">
              In this demonstration, nothing you enter is sent, submitted or stored. Your details
              stay only in the open page while you fill in the form, are never saved in your
              browser, and are never placed in web addresses or tracking. Refreshing the page,
              choosing "Start over" or finishing the demonstration clears them.
            </p>
            <p className="mt-3">
              Appointment dates and times you choose are preferences only, not bookings.
            </p>
          </div>
          <div>
            <h2>On the live website</h2>
            <p className="mt-3">
              When the website launches, your quote request will be delivered to {business.name} by
              email through a form-delivery service so Bob can reply about pricing and availability.
              Your details will be used only to respond to your request, and you will not be added
              to marketing messages. This section will be finalized, including the name of the
              delivery service, before launch.
            </p>
          </div>
          <div>
            <h2>Partnership inquiries</h2>
            <p className="mt-3">
              The partnership inquiry prepares a message inside your browser. Nothing is submitted,
              sent or stored by this website.
            </p>
          </div>
          <div>
            <h2>Contact buttons</h2>
            <p className="mt-3">
              In this private demonstration, Call, Text and Email buttons show a preview instead of
              opening your phone or email app.
            </p>
          </div>
          <div>
            <h2>Demonstration content</h2>
            <p className="mt-3">
              Photographs marked as sample imagery are illustrative and are not photographs of Bob's
              completed work.
            </p>
          </div>
          <div>
            <h2>Hosting</h2>
            <p className="mt-3">
              Like most websites, the hosting provider may process standard technical information,
              such as your IP address and browser type, to deliver pages. This website does not add
              analytics or advertising tracking.
            </p>
          </div>
          <div>
            <h2>Questions</h2>
            <p className="mt-3 break-words">
              Contact {business.name} at <span className="break-all">{business.email}</span>.
            </p>
            <p className="mt-6 text-sm text-slate/60">
              This notice describes the demonstration and will be replaced with a production privacy
              notice before launch.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
