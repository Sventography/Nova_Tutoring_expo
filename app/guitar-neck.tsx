import { useRouter } from "expo-router";
import GuitarNeckStudio from "./components/GuitarNeckStudio";

export default function GuitarNeckScreen() {
  const router = useRouter();
  return (
    <GuitarNeckStudio
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/(tabs)/discover");
      }}
    />
  );
}
