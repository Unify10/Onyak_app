const { existsSync } = require('node:fs');
const path = require('node:path');

module.exports = ({ config }) => {
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON || config.android?.googleServicesFile
    || (existsSync(path.join(__dirname, 'google-services.json')) ? './google-services.json' : undefined);
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const iosScheme = iosClientId?.endsWith('.apps.googleusercontent.com')
    ? `com.googleusercontent.apps.${iosClientId.replace('.apps.googleusercontent.com', '')}`
    : undefined;

  return {
    ...config,
    extra: {
      ...config.extra,
      eas: { ...config.extra?.eas, projectId: process.env.ONYAK_EAS_PROJECT_ID || config.extra?.eas?.projectId },
    },
    ios: { ...config.ios, bundleIdentifier: process.env.ONYAK_IOS_BUNDLE_IDENTIFIER || config.ios?.bundleIdentifier },
    android: {
      ...config.android,
      package: process.env.ONYAK_ANDROID_PACKAGE || config.android?.package,
      googleServicesFile,
    },
    plugins: [
      ...(config.plugins ?? []),
      ...(iosScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme: iosScheme }]] : []),
    ],
  };
};
