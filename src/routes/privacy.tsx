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
      <section className="on-dark under-header ink-glow text-white">
        <div className="wrap py-14 lg:py-20">
          <p className="eyebrow text-teal">Privacy</p>
          <h1 className="h-display mt-4 max-w-3xl">Information handling and privacy.</h1>
          <p className="mt-5 max-w-xl text-lg text-mist">
            {DEMO_MODE
              ? "A plain explanation of how this demonstration website behaves."
              : "A plain explanation of what happens to the information you enter."}
          </p>
        </div>
      </section>
      <section className="bg-paper section-y">
        <div className="wrap max-w-3xl space-y-8 text-lg text-slate/85 [&_h2]:text-[2rem] [&_h2]:font-bold [&_h2]:text-ink">
          <div>
            <h2>Booking requests</h2>
            <p className="mt-3">
              The booking form asks for your first and last name, phone number, how you would like
              to be contacted (and your email address only if you choose email), vehicle details,
              street address, city and ZIP code, the service and optional extras you choose and,
              optionally, a preferred appointment date and time, and up to four photos. When you
              send a request, we keep a copy of the estimate you were shown with it.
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
          <div id="photos">
            <h2>Photos</h2>
            <p className="mt-3">
              Adding photos to a booking request is optional. Your browser makes a smaller copy of
              each one, and location and camera information is removed.{" "}
              {DEMO_MODE
                ? "In this demonstration the photos stay in the open page and are not sent or stored."
                : "They are uploaded to the same private storage as your request, shown only to the owner, and deleted when the request is deleted. Photos you add but never send are removed automatically, usually within a day."}
            </p>
            {!DEMO_MODE && (
              <p className="mt-3">
                The QR code on a computer opens a page on your phone that can add photos to that one
                request for up to an hour. Anyone who scans the code during that time can see and
                add photos, so don't share it.
              </p>
            )}
          </div>

          <div id="travel-distance">
            <h2>Travel distance</h2>
            <p className="mt-3">
              To estimate travel, the street address, city and ZIP you type on the booking form are
              sent, when you move past the address step, to the US Census Bureau's address lookup.
              This website does not log or store that lookup.
            </p>
          </div>

          <div id="returning-customers">
            <h2>Returning customers and plans</h2>
            <p className="mt-3">
              The returning customer page can find your last visit: enter your phone number, first
              name and last name. Only when all three match an earlier request does it show your
              first name and that visit's service, vehicle type and add-ons. It never shows an
              address, email, phone number or notes, and tries are limited. This website does not
              save your details on your phone or computer. A request sent from that page includes
              your name, phone number, vehicle type, the service and extras you choose, the service
              address or ZIP and, optionally, a preferred day, time of day and note. It goes to the
              same private inbox as a booking request.
            </p>
            <p className="mt-3">
              If Bob puts you on a plan, he may send you a private link that shows your first name,
              your plan, visits left, next visit and last service. Anyone who has the link can see
              those, so keep it private. Ask Bob to replace it or switch it off at any time.
            </p>
          </div>
          <div id="visit-receipts">
            <h2>Visit receipts</h2>
            <p className="mt-3">
              After a job, Bob may text you a private link. It shows your first name, the date,
              service, vehicle and price, and your plan and next visit if you have one. It does not
              show your last name, address, phone number or email. Anyone who has the link can see
              that page and use it to request a visit in your name, so keep it private. Ask Bob to
              replace it or switch it off at any time. The page is not listed in search engines.
            </p>
          </div>
          <div id="texts">
            <h2>Texts from Bob</h2>
            <p className="mt-3">
              Bob may text you about your booking and, if it has been a while since your last
              detail, send an occasional follow-up (no more than two until you book again). He sends
              each text himself. Reply STOP to end them.
            </p>
          </div>
          <div id="friend-referrals">
            <h2>Sending a friend</h2>
            <p className="mt-3">
              The "Share with a friend" link carries a random code and nothing about you. If your
              friend books through it, you each get a discount once: they on their first detail, you
              on your next one after theirs. Bob sees that you sent them, and each of your first
              names next to the discount.
            </p>
          </div>
          <div id="community-requests">
            <h2>Community appointment requests</h2>
            <p className="mt-3">
              Partner communities have a private page with upcoming detailing visits. These pages
              are not listed in search engines. To request a time we ask for your name, mobile phone
              number and vehicle make and model, and, if you wish, your email address, vehicle color
              and a short note. We do not ask for an account, password, home address, apartment
              number or payment.
            </p>
            {DEMO_MODE ? (
              <p className="mt-3">
                In this demonstration, what you type is checked but not stored or sent. A sample
                request is created instead.
              </p>
            ) : (
              <p className="mt-3">
                Your details are sent securely to {business.name} and saved in a private inbox that
                only the owner can open. They are used only to arrange your appointment and to reply
                to you. Other residents and property staff cannot see them. A spam-check (Cloudflare
                Turnstile) runs when you send a request.
              </p>
            )}
            <p className="mt-3">
              On the live website, appointment records are kept for the period in the owner's
              retention setting and then deleted.
            </p>
            <p className="mt-3">
              After you send a request you get a private status link. It is the only way to check
              the outcome, and anyone who has it can see your appointment details, so keep it
              private. The secret part of the link sits after the # sign, so your browser does not
              send it with the page address. It is sent securely only when the page checks your
              appointment, and it is removed from the address bar after the page opens. Your
              reference number alone does not give access.
            </p>
            <p className="mt-3">
              This website does not automatically send residents emails or text messages about
              requests; Bob contacts you himself. Community pages have no analytics or tracking
              scripts, and requesting a time does not take payment.
            </p>
          </div>
          {DEMO_MODE && (
            <div>
              <h2>On the live website</h2>
              <p className="mt-3">
                When the website launches, booking requests will be saved in a private inbox for{" "}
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
                : "Partnership inquiries are handled the same way as booking requests: sent securely to the owner's private inbox and used only to reply."}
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
          {DEMO_MODE && (
            <div>
              <h2>Demonstration content</h2>
              <p className="mt-3">
                Photographs marked as sample imagery are illustrative and are not photographs of
                Bob's completed work.
              </p>
            </div>
          )}
          <div>
            <h2>Hosting</h2>
            <p className="mt-3">
              Like most websites, the hosting provider may process standard technical information,
              such as your IP address and browser type, to deliver pages. This website does not add
              analytics or advertising tracking. A request notes where the visit came from (a tag in
              the link, the name of the site that linked here, or "direct"), with no cookies; this
              tab remembers it until you close it.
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
