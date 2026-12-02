import { createFileRoute } from "@tanstack/react-router";
import { business } from "@/content";
import { DEMO_MODE } from "@/config/demo";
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
            {DEMO_MODE ? (
              <p className="mt-3">
                In this demonstration, nothing you enter is sent, submitted or stored. Your details
                stay only in the open page while you fill in the form, are never saved in your
                browser, and are never placed in web addresses or tracking. Refreshing the page,
                choosing "Start over" or finishing the demonstration clears them.
              </p>
            ) : (
              <p className="mt-3">
                When you submit the form, your request is sent securely to {business.name} and saved
                in a private inbox that only the owner can open. It is used only to reply to your
                request. Finished requests are deleted after about a year. The form does not save
                your details in your browser, and does not put them in web addresses or tracking. A
                spam-check (Cloudflare Turnstile) runs when you submit.
              </p>
            )}
            <p className="mt-3">
              Appointment dates and times you choose are preferences only, not bookings.
            </p>
          </div>
          {DEMO_MODE && (
            <div>
              <h2>On the live website</h2>
              <p className="mt-3">
                When the website launches, quote requests will be saved in a private inbox for{" "}
                {business.name} so Bob can reply about pricing and availability. Your details will
                be used only to respond to your request. This section will be finalized before
                launch.
              </p>
            </div>
          )}
          <div>
            <h2>Partnership inquiries</h2>
            <p className="mt-3">
              {DEMO_MODE
                ? "The partnership inquiry prepares a message inside your browser. Nothing is submitted, sent or stored by this website."
                : "Partnership inquiries are handled the same way as quote requests: sent securely to the owner's private inbox and used only to reply."}
            </p>
          </div>
          <div>
            <h2>Contact buttons</h2>
            <p className="mt-3">
              {DEMO_MODE
                ? "In this private demonstration, Call, Text and Email buttons show a preview instead of opening your phone or email app."
                : "Call, Text and Email buttons open your phone or email app. Nothing is sent until you send it."}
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
            {DEMO_MODE && (
              <p className="mt-6 text-sm text-slate/75">
                This notice describes the demonstration and will be replaced with a production
                privacy notice before launch.
              </p>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
