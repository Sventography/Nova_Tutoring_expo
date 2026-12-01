const { copyFile, mkdir } = require("node:fs/promises");
const path = require("node:path");
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require("expo/config-plugins");

module.exports = function withPrivateDatabaseBackup(config) {
  config = withAndroidManifest(config, (mod) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    application.$["android:fullBackupContent"] = "@xml/nova_backup_rules";
    application.$["android:dataExtractionRules"] = "@xml/nova_data_extraction_rules";
    return mod;
  });
  return withDangerousMod(config, ["android", async (mod) => {
    const directory = path.join(mod.modRequest.platformProjectRoot, "app/src/main/res/xml");
    await mkdir(directory, { recursive: true });
    for (const file of ["nova_backup_rules.xml", "nova_data_extraction_rules.xml"]) {
      await copyFile(path.join(__dirname, "android-backup", file), path.join(directory, file));
    }
    return mod;
  }]);
};
