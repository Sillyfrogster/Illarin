import { Gate } from "@/components/ui/gate";

export function NeedsTwoStep() {
  return (
    <Gate
      action="Turn it on"
      className="mx-auto my-16"
      heading="Staff pages need two-step sign-in"
      href="/settings#security"
      line="Turn it on in Settings, then come back."
    />
  );
}
