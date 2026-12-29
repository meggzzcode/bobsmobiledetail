import { useEffect, useState, type FormEvent } from "react";
import { btn } from "@/components/site/btn";
import { field, labelCls } from "@/components/manager/schedule/Sheet";
import { DEMO_MODE } from "@/config/demo";
import { getStartAddress, saveStartAddress } from "@/features/manager/travel";

/** Where Bob parks: one fixed place, never his current location. Stored only in the owner settings. */
export function StartAddressCard() {
  const [address, setAddress] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!DEMO_MODE) getStartAddress().then(setAddress, () => setMsg("We couldn't load it."));
  }, []);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (DEMO_MODE) return setMsg("Not saved in the demonstration.");
    try {
      setAddress(await saveStartAddress(address.trim()));
      setMsg("Saved.");
    } catch {
      setMsg("That wasn't saved. Check your connection and try again.");
    }
  }
  return (
    <form onSubmit={save} className="space-y-3 rounded-lg border border-line-light bg-white p-4">
      <label htmlFor="start-address" className={labelCls}>
        Address where you park
      </label>
      <input
        id="start-address"
        className={field}
        autoComplete="street-address"
        maxLength={160}
        placeholder="Street, city, state ZIP"
        value={address}
        onChange={(e) => setAddress(e.target.value)}
      />
      <p className="text-sm text-muted-ink">
        Only you can see this. Travel is measured from here; if empty, from Hiram 30141.
      </p>
      <button type="submit" className={btn({ size: "sm" })}>
        Save
      </button>
      {msg && (
        <p role="status" className="text-sm text-ink">
          {msg}
        </p>
      )}
    </form>
  );
}
