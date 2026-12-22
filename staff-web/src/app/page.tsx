import { redirect } from "next/navigation";
import { StaffLoginForm } from "./portal/StaffLoginForm";

export const dynamic = "force-dynamic";

export default function HomePage() {
  if (process.env.SILA_STAFF_PORTAL_KEY?.trim()) {
    redirect("/visit");
  }
  return <StaffLoginForm />;
}
