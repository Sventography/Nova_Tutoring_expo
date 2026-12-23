import { Redirect } from "expo-router";

/** Legacy Home route. Island is the current home surface for streak and habitat visits. */
export default function HomeRedirect() {
  return <Redirect href="/(tabs)/island" />;
}
