import { Redirect } from "expo-router";

/** Keep saved Home links usable without creating another tab. */
export default function HomeRedirect() {
  return <Redirect href="/(tabs)/island" />;
}
