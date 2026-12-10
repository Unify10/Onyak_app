const { withFinalizedMod } = require('expo/config-plugins');
const { readFile, writeFile } = require('node:fs/promises');
const path = require('node:path');

const foreground = '<foreground android:drawable="@mipmap/ic_launcher_foreground"/>';
const insetForeground = `<foreground>
      <inset android:drawable="@mipmap/ic_launcher_foreground" android:inset="19%" />
    </foreground>`;

module.exports = function withAndroidLauncherIcon(config) {
  return withFinalizedMod(config, ['android', async mod => {
    const iconDirectory = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/mipmap-anydpi-v26');

    // Android 홈 화면의 마스크 안에 로고와 글자가 들어오도록 여백을 둡니다.
    for (const filename of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
      const file = path.join(iconDirectory, filename);
      const xml = await readFile(file, 'utf8');
      if (!xml.includes(foreground) && !xml.includes(insetForeground)) {
        throw new Error('Android 런처 아이콘의 전경 이미지를 찾을 수 없어요.');
      }
      await writeFile(file, xml.replace(foreground, insetForeground));
    }

    return mod;
  }]);
};
