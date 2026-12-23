import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Home } from "@/components/home/Home";

export default async function HomePage() {
  if ((await cookies()).has("illarin_session")) redirect("/browse");
  return <Home />;
}
