package com.ultrabar.launch.common.utils;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import android.widget.Toast;
import androidx.media3.exoplayer.upstream.CmcdConfiguration;
import java.io.DataOutputStream;
import org.apache.commons.lang3.StringUtils;
import xilef.util.base.LogUtils;

/* JADX INFO: loaded from: classes3.dex */
public class RootAdbUtils {
    public static final String TAG = "ADB";
    private static boolean sHasChecked = false;

    public static void tryEnableAdbOnBoot(Context context, int i) {
        if (sHasChecked) {
            return;
        }
        if (SystemClock.elapsedRealtime() > 40000) {
            LogUtils.d(TAG, "开机时间超过40秒跳过，无线模式执行逻辑");
            return;
        }
        sHasChecked = true;
        if (!autoRestartAdbViaRoot(i)) {
            openWirelessDebuggingSettings(context);
        }
        LogUtils.d(TAG, "重启无线adb调试模式了");
    }

    /* JADX WARN: Code duplicated, block: B:22:0x0062 A[Catch: Exception -> 0x0065, TRY_LEAVE, TryCatch #5 {Exception -> 0x0065, blocks: (B:20:0x005d, B:22:0x0062), top: B:34:0x005d }] */
    /* JADX WARN: Code duplicated, block: B:28:0x006e A[Catch: Exception -> 0x0071, TRY_LEAVE, TryCatch #7 {Exception -> 0x0071, blocks: (B:26:0x0069, B:28:0x006e), top: B:36:0x0069 }] */
    private static boolean autoRestartAdbViaRoot(int i) throws Throwable {
        Process processExec;
        DataOutputStream dataOutputStream = null;
        try {
            processExec = Runtime.getRuntime().exec(CmcdConfiguration.KEY_STARTUP);
            try {
                DataOutputStream dataOutputStream2 = new DataOutputStream(processExec.getOutputStream());
                try {
                    dataOutputStream2.writeBytes("setprop persist.adb.tcp.port " + i + StringUtils.LF);
                    dataOutputStream2.writeBytes("stop adbd\n");
                    dataOutputStream2.writeBytes("start adbd\n");
                    dataOutputStream2.writeBytes("exit\n");
                    dataOutputStream2.flush();
                    processExec.waitFor();
                    boolean z = processExec.exitValue() == 0;
                    try {
                        dataOutputStream2.close();
                        if (processExec != null) {
                            processExec.destroy();
                        }
                    } catch (Exception unused) {
                    }
                    return z;
                } catch (Exception unused2) {
                    dataOutputStream = dataOutputStream2;
                    if (dataOutputStream != null) {
                        try {
                            dataOutputStream.close();
                            if (processExec != null) {
                                processExec.destroy();
                            }
                        } catch (Exception unused3) {
                            return false;
                        }
                    } else if (processExec != null) {
                        processExec.destroy();
                    }
                    return false;
                } catch (Throwable th) {
                    th = th;
                    dataOutputStream = dataOutputStream2;
                    if (dataOutputStream != null) {
                        try {
                            dataOutputStream.close();
                            if (processExec != null) {
                                processExec.destroy();
                            }
                        } catch (Exception unused4) {
                            throw th;
                        }
                    } else if (processExec != null) {
                        processExec.destroy();
                    }
                    throw th;
                }
            } catch (Exception unused5) {
            } catch (Throwable th2) {
                th = th2;
            }
        } catch (Exception unused6) {
            processExec = null;
        } catch (Throwable th3) {
            th = th3;
            processExec = null;
        }
    }

    private static void openWirelessDebuggingSettings(Context context) {
        Intent intent;
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                intent = new Intent("android.settings.WIRELESS_DEBUGGING_SETTINGS");
            } else {
                intent = new Intent("android.settings.APPLICATION_DEVELOPMENT_SETTINGS");
            }
            intent.addFlags(268435456);
            context.startActivity(intent);
        } catch (Exception unused) {
            Toast.makeText(context, "无法自动跳转，请手动前往开发者选项", 0).show();
        }
    }
}