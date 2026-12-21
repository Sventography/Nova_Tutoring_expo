import { useRouter } from "expo-router";
import SingingCoach from "../features/singingCoach/SingingCoach";

export default function SingingCoachScreen() {
  const router = useRouter();
  return (
    <SingingCoach
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/discover");
      }}
    />
  );
}
