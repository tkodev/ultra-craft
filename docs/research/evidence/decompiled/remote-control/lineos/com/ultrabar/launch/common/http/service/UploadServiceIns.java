package com.ultrabar.launch.common.http.service;

import android.text.TextUtils;
import chief.utils.SettingsNet;
import com.ultrabar.launch.common.context.AppContext;
import com.ultrabar.launch.common.module.ModuleSupervisor;
import com.ultrabar.launch.common.module.base.Module;
import com.ultrabar.launch.common.utils.HotspotUtils;
import com.ultrabar.launch.events.profile.ReloadProfileEvent;
import com.yanzhenjie.andserver.http.multipart.MultipartFile;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Field;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import quantum.link.QLinkSDK;
import quantum.link.base.QLinkProperty;
import quantum.link.product.QLinkProductId;
import quantum.link.product.vivocube.QLinkVivoCube;
import xilef.util.base.LogUtils;

/* JADX INFO: loaded from: classes3.dex */
public class UploadServiceIns {
    private static final List<String> ALLOWED_IMG_EXTENSIONS = Arrays.asList("jpg", "jpeg", "png", "webp", "gif");
    private static final long MAX_ZIP_SIZE = 52428800;
    public static final String TAG = "UploadServiceIns";

    public Map<String, Object> uploadConfig(String str, MultipartFile multipartFile) {
        if (str == null || str.isEmpty()) {
            return HttpResult.onError("serial required");
        }
        try {
            Module module = ModuleSupervisor.getIns().getModule(str);
            try {
                String serverIp = getServerIp(module);
                if (serverIp != null && !serverIp.isEmpty()) {
                    return UploadService.saveFile(AppContext.context, multipartFile, "tgz", str + ".tgz", 104857600L, new UpdateUI(module, serverIp), ".tgz");
                }
                return HttpResult.onError("hotspotIp ip address is empty");
            } catch (Throwable th) {
                th.printStackTrace();
                return HttpResult.onError(th.getMessage());
            }
        } catch (Exception e) {
            e.printStackTrace();
            return HttpResult.onError(e.getMessage());
        }
    }

    private String getServerIp(Module module) {
        String netSsid = getNetSsid((QLinkVivoCube) module.operate(QLinkVivoCube.class));
        if (!TextUtils.isEmpty(netSsid) && !netSsid.equals(QLinkSDK.getInstance().getHotspotUtils().getConfig().BSSID)) {
            return new SettingsNet.WifiProxy(AppContext.context, null).getIP();
        }
        return HotspotUtils.getHotspotIp();
    }

    private static String getNetSsid(QLinkVivoCube qLinkVivoCube) {
        if (qLinkVivoCube == null) {
            return null;
        }
        try {
            Field declaredField = QLinkVivoCube.class.getDeclaredField("mNetSsid");
            declaredField.setAccessible(true);
            return (String) declaredField.get(qLinkVivoCube);
        } catch (IllegalAccessException | NoSuchFieldException e) {
            e.printStackTrace();
            return null;
        }
    }

    private static class UpdateUI implements UploadService.UploadCallback {
        private final String ipAddress;
        private final Module module;

        public UpdateUI(Module module, String str) {
            this.module = module;
            this.ipAddress = str;
        }

        @Override // com.ultrabar.launch.common.http.service.UploadService.UploadCallback
        public Map<String, Object> process(File file, String str, final UploadService.UploadCallback.OnResult onResult) {
            final CompletableFuture completableFuture = new CompletableFuture();
            if (this.module.getProductId() == QLinkProductId.VIVO_CUBE) {
                final String str2 = String.format("http://%s:8080%s", this.ipAddress, str);
                this.module.upgrade(str2, new Module.WriteCallback() { // from class: com.ultrabar.launch.common.http.service.UploadServiceIns.UpdateUI.1
                    @Override // quantum.link.base.QLinkProperty.WriteCallback
                    public void onFailure(QLinkProperty qLinkProperty, int i, Exception exc) {
                        LogUtils.w(UploadServiceIns.TAG, "模块更新失败:%s,code:%s,err:%s", str2, Integer.valueOf(i), exc.getMessage());
                        completableFuture.complete(onResult.onFail(i, exc.getMessage()));
                    }

                    @Override // quantum.link.base.QLinkProperty.WriteCallback
                    public void onSuccess(QLinkProperty qLinkProperty) {
                        completableFuture.complete(onResult.onSuccess());
                    }
                });
            }
            try {
                return (Map) completableFuture.get(5L, TimeUnit.SECONDS);
            } catch (Exception unused) {
                return onResult.onFail(-1, "write update command success,update timeout");
            }
        }
    }

    public Map<String, Object> uploadZip(String str, MultipartFile multipartFile, boolean z) {
        if (multipartFile == null || multipartFile.isEmpty()) {
            return HttpResult.onError("file required");
        }
        String filename = multipartFile.getFilename();
        if (TextUtils.isEmpty(filename) || !filename.toLowerCase().endsWith(".zip")) {
            return HttpResult.onError("zip required");
        }
        if (multipartFile.getSize() > MAX_ZIP_SIZE) {
            return HttpResult.onError("zip max 50MB");
        }
        File externalFilesDir = AppContext.context.getExternalFilesDir(null);
        if (str != null && !str.isEmpty()) {
            externalFilesDir = new File(externalFilesDir, File.separator + str);
        }
        if (z && externalFilesDir.exists() && !deleteDirFiles(externalFilesDir)) {
            return HttpResult.onError("clear history file fail");
        }
        if (!externalFilesDir.exists() && !externalFilesDir.mkdirs()) {
            return HttpResult.onError("create subdir fail");
        }
        try {
            int iUnzipWithStructure = unzipWithStructure(multipartFile.getStream(), externalFilesDir);
            onUpdateProfile();
            return HttpResult.onSuccess(Integer.valueOf(iUnzipWithStructure));
        } catch (IOException e) {
            e.printStackTrace();
            return HttpResult.onError("unzipExtra ex:" + e.getMessage());
        }
    }

    private void onUpdateProfile() {
        AppContext.context.getEventSource().triggerEvent(ReloadProfileEvent.create("unzip icon"));
    }

    private int unzipWithStructure(InputStream inputStream, File file) throws IOException {
        ZipInputStream zipInputStream = new ZipInputStream(new BufferedInputStream(inputStream));
        try {
            byte[] bArr = new byte[4096];
            String canonicalPath = file.getCanonicalPath();
            int i = 0;
            while (true) {
                ZipEntry nextEntry = zipInputStream.getNextEntry();
                if (nextEntry != null) {
                    String name = nextEntry.getName();
                    if (name.contains("__MACOSX") || name.endsWith(".DS_Store")) {
                        zipInputStream.closeEntry();
                    } else {
                        File file2 = new File(file, name);
                        if (!file2.getCanonicalPath().startsWith(canonicalPath)) {
                            throw new SecurityException("检测到非法的路径穿越攻击!");
                        }
                        if (nextEntry.isDirectory()) {
                            if (!file2.exists()) {
                                file2.mkdirs();
                            }
                            zipInputStream.closeEntry();
                        } else {
                            if (isImageFile(file2.getName())) {
                                File parentFile = file2.getParentFile();
                                if (parentFile != null && !parentFile.exists()) {
                                    parentFile.mkdirs();
                                }
                                FileOutputStream fileOutputStream = new FileOutputStream(file2);
                                while (true) {
                                    try {
                                        int i2 = zipInputStream.read(bArr);
                                        if (i2 <= 0) {
                                            break;
                                        }
                                        fileOutputStream.write(bArr, 0, i2);
                                    } catch (Throwable th) {
                                        try {
                                            fileOutputStream.close();
                                        } catch (Throwable th2) {
                                            th.addSuppressed(th2);
                                        }
                                        throw th;
                                    }
                                    try {
                                        zipInputStream.close();
                                    } catch (Throwable th3) {
                                        th.addSuppressed(th3);
                                    }
                                    throw th;
                                }
                                fileOutputStream.close();
                                i++;
                            }
                            zipInputStream.closeEntry();
                        }
                    }
                } else {
                    zipInputStream.close();
                    return i;
                }
            }
        } catch (Throwable th4) {
            zipInputStream.close();
            throw th4;
        }
    }

    private boolean deleteDirFiles(File file) {
        File[] fileArrListFiles;
        if (file == null || !file.exists()) {
            return true;
        }
        if (file.isDirectory() && (fileArrListFiles = file.listFiles()) != null) {
            for (File file2 : fileArrListFiles) {
                if (!deleteDirFiles(file2)) {
                    return false;
                }
            }
        }
        return file.delete();
    }

    private boolean isImageFile(String str) {
        int iLastIndexOf;
        if (TextUtils.isEmpty(str) || (iLastIndexOf = str.lastIndexOf(".")) == -1) {
            return false;
        }
        return ALLOWED_IMG_EXTENSIONS.contains(str.substring(iLastIndexOf + 1).toLowerCase());
    }
}