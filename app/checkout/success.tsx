import { legacyCheckoutRoute } from "../../features/commerce/legacyCheckoutRoute";
import React from "react";
import { Link } from "expo-router";
import { Text, View } from "react-native";

// A checkout redirect is not a receipt. Only a verified server can fulfil an order.
function SuccessPage() {
  return (
    <View style={{flex: 1, padding: 24, justifyContent: "center", backgroundColor: "#020713"}}>
      <Text style={{color: "#cfeaf0", fontSize: 18}}>
        Return to the Shop to check your purchases. If a paid item is missing, keep your receipt for support.
      </Text>
      <Link href="/(tabs)/shop" style={{color: "#8be9ff", marginTop: 16}}>Open Shop</Link>
    </View>
  );
}

export default legacyCheckoutRoute(SuccessPage);
