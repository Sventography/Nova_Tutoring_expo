import { useAuth as useAccountAuth } from "../app/context/AuthContext";
export { AuthProvider } from "../app/context/AuthContext";

export function useAuth() {
  const { user, loading, login, logout, signUp } = useAccountAuth();
  return { user, loading, login, logout, register: signUp };
}
