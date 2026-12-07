// Ordinary JADX excerpt: MainActivity.FileBridge.installApk; source lines 1091–1132.
        @JavascriptInterface
        public String installApk(String str) {
            Uri uriFromFile;
            JSONObject jSONObject = new JSONObject();
            try {
                File file = new File(str);
                if (file.exists() && file.isFile()) {
                    if (!"apk".equals(getExtension(file.getName()))) {
                        jSONObject.put("ok", false);
                        jSONObject.put("error", "Not an APK file");
                        return jSONObject.toString();
                    }
                    Intent intent = new Intent("android.intent.action.VIEW");
                    intent.setFlags(268435456);
                    intent.addFlags(1);
                    if (Build.VERSION.SDK_INT >= 24) {
                        uriFromFile = FileProvider.getUriForFile(MainActivity.this, MainActivity.this.getPackageName() + ".fileprovider", file);
                    } else {
                        uriFromFile = Uri.fromFile(file);
                    }
                    intent.setDataAndType(uriFromFile, "application/vnd.android.package-archive");
                    Log.i(MainActivity.TAG, "installApk: launching installer for " + str + " uri=" + uriFromFile);
                    MainActivity.this.startActivity(intent);
                    jSONObject.put("ok", true);
                    return jSONObject.toString();
                }
                jSONObject.put("ok", false);
                jSONObject.put("error", "APK file not found");
                return jSONObject.toString();
            } catch (Exception e) {
                Log.e(MainActivity.TAG, "installApk error for " + str, e);
                try {
                    jSONObject.put("ok", false);
                    jSONObject.put("error", e.getMessage() != null ? e.getMessage() : "Unknown error");
                } catch (Exception unused) {
                }
            }
        }

        @JavascriptInterface
        public String openFile(String str, String str2) {
            Uri uriFromFile;
