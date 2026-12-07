package com.ultrabar.launch.common.communication.message.scene;

import androidx.exifinterface.media.ExifInterface;
import androidx.media3.exoplayer.upstream.CmcdConfiguration;
import androidx.media3.extractor.metadata.icy.IcyHeaders;
import com.alibaba.fastjson.serializer.PropertyFilter;
import com.iflytek.aiui.AIUIConstant;
import com.ultrabar.launch.R;
import com.ultrabar.launch.common.bean.AppInfo;
import com.ultrabar.launch.common.bean.HomeData;
import com.ultrabar.launch.common.bean.parameter.TimerParamter;
import com.ultrabar.launch.common.bean.profile.Profile;
import com.ultrabar.launch.common.communication.message.IMessage;
import com.ultrabar.launch.common.communication.message.IReply;
import com.ultrabar.launch.common.communication.message.base.AbstractBaseMessage;
import com.ultrabar.launch.common.communication.message.base.MessageContext;
import com.ultrabar.launch.common.communication.utils.TreeSelectorOptimized;
import com.ultrabar.launch.common.context.AppContext;
import com.ultrabar.launch.common.enums.WidgetType;
import com.ultrabar.launch.common.manager.PluginServerManager;
import com.ultrabar.launch.common.mvvm.datasource.HomeDataSource;
import com.ultrabar.launch.common.utils.SharedPreferencesUtils;
import com.ultrabar.launch.common.utils.WhiteNoiseSoundReader;
import com.ultrabar.launch.events.timer.TimerEvent;
import com.ultrabar.plugin.model.Features;
import com.ultrabar.server.PluginSession;
import com.ultrabar.smart.bean.SceneAction;
import com.ultrabar.smart.bean.SceneActionOption;
import com.ultrabar.smart.device.Device;
import com.ultrabar.smart.device.DeviceManager;
import com.ultrabar.smart.device.IOperation;
import com.ultrabar.smart.enums.DeviceEnum;
import com.ultrabar.smart.enums.InputType;
import com.ultrabar.smart.enums.UiType;
import com.ultrabar.smart.scene.Scene;
import com.ultrabar.smart.scene.enums.ActionType;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.stream.Collectors;

/* JADX INFO: loaded from: classes3.dex */
public class GetSceneActionMessage extends AbstractBaseMessage implements IMessage {
    public static final String TAG = "GetSceneActionMessage";
    private final PropertyFilter filter = new PropertyFilter() { // from class: com.ultrabar.launch.common.communication.message.scene.GetSceneActionMessage.1
        @Override // com.alibaba.fastjson.serializer.PropertyFilter
        public boolean apply(Object obj, String str, Object obj2) {
            return ("attr".equals(str) || "parentId".equals(str) || "attribute".equals(str)) ? false : true;
        }
    };

    public static class CorebarActionId {
        public static final String BRIGHT_ID = "corebar.bright";
        public static final String COREBAR_ID = "corebar";
        public static final String VOLUME_ID = "corebar.volume";
    }

    @Override // com.ultrabar.launch.common.communication.message.IMessage
    public void onMessage(MessageContext messageContext, IReply iReply) {
        success(iReply, getActions(messageContext.parseStr()), this.filter);
    }

    private List<SceneAction> getActions(String str) {
        ArrayList arrayList = new ArrayList(getDelayAction());
        arrayList.add(getChangeProfileAction(null));
        arrayList.add(getPCControlAction(null));
        arrayList.add(getPluginAction(null));
        arrayList.addAll(getCoreBarAction());
        arrayList.addAll(getModuleAction());
        arrayList.addAll(getDeviceAction());
        arrayList.addAll(getScene());
        arrayList.addAll(getOtherAction());
        return new TreeSelectorOptimized(arrayList, new TreeSelectorOptimized.ParentIdExtractor<SceneAction>() { // from class: com.ultrabar.launch.common.communication.message.scene.GetSceneActionMessage.2
            @Override // com.ultrabar.launch.common.communication.utils.TreeSelectorOptimized.ParentIdExtractor
            public String getParentId(SceneAction sceneAction) {
                if (sceneAction.getParentId() == null || sceneAction.getParentId().isEmpty()) {
                    return "";
                }
                return sceneAction.getParentId();
            }
        }).getChildren(str);
    }

    private List<SceneAction> getOtherApply(String str) {
        ArrayList arrayList = new ArrayList();
        SceneAction sceneAction = new SceneAction();
        sceneAction.setParentId(str);
        sceneAction.setId("activity");
        sceneAction.setObjectName(getString(R.string.app));
        sceneAction.setName(getString(R.string.app_start));
        sceneAction.setLast(true);
        sceneAction.setType(ActionType.ACTIVITY);
        List<SceneActionOption> list = (List) new HomeDataSource(AppContext.context).getInsAppInfo(AIUIConstant.KEY_SCENE).stream().map(new Function() { // from class: com.ultrabar.launch.common.communication.message.scene.GetSceneActionMessage$$ExternalSyntheticLambda4
            @Override // java.util.function.Function
            public final Object apply(Object obj) {
                return GetSceneActionMessage.lambda$getOtherApply$0((AppInfo) obj);
            }
        }).collect(Collectors.toList());
        SceneAction sceneAction2 = new SceneAction();
        sceneAction2.setId(IcyHeaders.REQUEST_HEADER_ENABLE_METADATA_VALUE);
        sceneAction2.setUiType(UiType.SELECT);
        sceneAction2.setInputType(InputType.STR);
        sceneAction2.setName("");
        sceneAction2.setOptions(list);
        sceneAction2.setUnit("");
        sceneAction2.setLast(null);
        sceneAction.addComponent(sceneAction2);
        arrayList.add(sceneAction);
        return arrayList;
    }

    static /* synthetic */ SceneActionOption lambda$getOtherApply$0(AppInfo appInfo) {
        return new SceneActionOption(appInfo.getAppName(), appInfo.getPackageName());
    }

    private List<SceneAction> getOtherWhiteNoise(String str) {
        List<WhiteNoiseSoundReader.WhiteNoiseSound> listQueryAll = WhiteNoiseSoundReader.queryAll(AppContext.context);
        if (listQueryAll.isEmpty()) {
            return null;
        }
        ArrayList arrayList = new ArrayList();
        SceneAction sceneAction = new SceneAction();
        sceneAction.setParentId(str);
        sceneAction.setId("sound");
        sceneAction.setObjectName(getString(R.string.soundscape));
        sceneAction.setName(getString(R.string.soundscape));
        sceneAction.setLast(true);
        sceneAction.setType(ActionType.SOUND_SCAPE);
        List<SceneActionOption> list = (List) listQueryAll.stream().map(new Function() { // from class: com.ultrabar.launch.common.communication.message.scene.GetSceneActionMessage$$ExternalSyntheticLambda3
            @Override // java.util.function.Function
            public final Object apply(Object obj) {
                return GetSceneActionMessage.lambda$getOtherWhiteNoise$1((WhiteNoiseSoundReader.WhiteNoiseSound) obj);
            }
        }).collect(Collectors.toList());
        SceneAction sceneAction2 = new SceneAction();
        sceneAction2.setId(IcyHeaders.REQUEST_HEADER_ENABLE_METADATA_VALUE);
        sceneAction2.setUiType(UiType.SELECT);
        sceneAction2.setInputType(InputType.STR);
        sceneAction2.setName("");
        sceneAction2.setOptions(list);
        sceneAction2.setUnit("");
        sceneAction2.setLast(null);
        sceneAction.addComponent(sceneAction2);
        arrayList.add(sceneAction);
        return arrayList;
    }

    static /* synthetic */ SceneActionOption lambda$getOtherWhiteNoise$1(WhiteNoiseSoundReader.WhiteNoiseSound whiteNoiseSound) {
        return new SceneActionOption(whiteNoiseSound.name, whiteNoiseSound.soundId);
    }

    private List<SceneAction> getOtherAppCapabilityAction(String str) {
        ArrayList arrayList = new ArrayList();
        SceneAction sceneAction = new SceneAction();
        sceneAction.setParentId(str);
        sceneAction.setId("capability");
        sceneAction.setObjectName(getString(R.string.app_capability));
        sceneAction.setName(getString(R.string.app_capability));
        sceneAction.setLast(true);
        sceneAction.setType(ActionType.APP_CAPABILITY);
        SceneAction appActionOptions = getAppActionOptions();
        if (appActionOptions == null) {
            return null;
        }
        sceneAction.addComponent(appActionOptions);
        arrayList.add(sceneAction);
        return arrayList;
    }

    private SceneAction getAppActionOptions() {
        Collection<PluginSession> session = PluginServerManager.getInstance().getSession();
        final ArrayList arrayList = new ArrayList();
        session.forEach(new Consumer() { // from class: com.ultrabar.launch.common.communication.message.scene.GetSceneActionMessage$$ExternalSyntheticLambda1
            @Override // java.util.function.Consumer
            public final void accept(Object obj) {
                GetSceneActionMessage.lambda$getAppActionOptions$2(arrayList, (PluginSession) obj);
            }
        });
        SceneAction sceneAction = new SceneAction();
        sceneAction.setId(IcyHeaders.REQUEST_HEADER_ENABLE_METADATA_VALUE);
        sceneAction.setUiType(UiType.SELECT);
        sceneAction.setInputType(InputType.STR);
        sceneAction.setName(getString(R.string.app));
        sceneAction.setOptions(arrayList);
        sceneAction.setUnit("");
        sceneAction.setLast(null);
        if (arrayList.isEmpty()) {
            return null;
        }
        return sceneAction;
    }

    static /* synthetic */ void lambda$getAppActionOptions$2(List list, PluginSession pluginSession) {
        if (pluginSession.actions(Features.CALL) == null || pluginSession.actions(Features.CALL).isEmpty()) {
            return;
        }
        list.add(new SceneActionOption(pluginSession.name(), pluginSession.packageName()));
    }

    private List<SceneAction> getOtherTimer(String str) {
        ArrayList arrayList = new ArrayList();
        SceneAction sceneAction = new SceneAction();
        sceneAction.setParentId(str);
        sceneAction.setId("timer");
        sceneAction.setObjectName(getString(R.string.timer));
        sceneAction.setName(getString(R.string.timer));
        sceneAction.setLast(true);
        sceneAction.setType(ActionType.TIMER);
        try {
            SceneAction sceneAction2 = new SceneAction();
            sceneAction2.setId(IcyHeaders.REQUEST_HEADER_ENABLE_METADATA_VALUE);
            sceneAction2.setUiType(UiType.SELECT);
            sceneAction2.setInputType(InputType.STR);
            sceneAction2.setName(getString(R.string.timer));
            sceneAction2.setUnit("");
            sceneAction2.setLast(null);
            List<Profile> profiles = SharedPreferencesUtils.getIns().getData().getProfiles();
            ArrayList arrayList2 = new ArrayList();
            for (Profile profile : profiles) {
                for (HomeData homeData : profile.getHomeData()) {
                    if (homeData.getType() == WidgetType.TIMER && homeData.getParam() != null) {
                        arrayList2.add(new SceneActionOption(String.format("%s-%s", profile.getName(), ((TimerParamter) homeData.getParam(TimerParamter.class)).getTime()), homeData.getId()));
                    }
                }
            }
            sceneAction2.setOptions(arrayList2);
            ArrayList arrayList3 = new ArrayList();
            arrayList3.add(new SceneActionOption(getString(R.string.action_start), TimerEvent.Command.START.name()));
            arrayList3.add(new SceneActionOption(getString(R.string.action_pause), TimerEvent.Command.PAUSE.name()));
            arrayList3.add(new SceneActionOption(getString(R.string.action_resume), TimerEvent.Command.RESUM.name()));
            arrayList3.add(new SceneActionOption(getString(R.string.action_cancel), TimerEvent.Command.CANCEL.name()));
            arrayList3.add(new SceneActionOption(getString(R.string.action_restart), TimerEvent.Command.RESTART.name()));
            SceneAction sceneAction3 = new SceneAction();
            sceneAction3.setId(ExifInterface.GPS_MEASUREMENT_2D);
            sceneAction3.setUiType(UiType.SELECT);
            sceneAction3.setInputType(InputType.STR);
            sceneAction3.setName(getString(R.string.action_generic));
            sceneAction3.setOptions(arrayList3);
            sceneAction3.setUnit("");
            sceneAction3.setLast(null);
            sceneAction.addComponent(sceneAction2);
            sceneAction.addComponent(sceneAction3);
        } catch (Exception e) {
            e.printStackTrace();
        }
        arrayList.add(sceneAction);
        return arrayList;
    }

    private List<SceneAction> getOtherAction() {
        ArrayList arrayList = new ArrayList();
        SceneAction sceneAction = new SceneAction();
        sceneAction.setName(getString(R.string.other));
        sceneAction.setObjectName("");
        sceneAction.setId("sc.other");
        sceneAction.setLast(false);
        arrayList.add(sceneAction);
        arrayList.addAll(getOtherApply(sceneAction.getId()));
        List<SceneAction> otherWhiteNoise = getOtherWhiteNoise(sceneAction.getId());
        if (otherWhiteNoise != null) {
            arrayList.addAll(otherWhiteNoise);
        }
        List<SceneAction> otherAppCapabilityAction = getOtherAppCapabilityAction(sceneAction.getId());
        if (otherAppCapabilityAction != null) {
            arrayList.addAll(otherAppCapabilityAction);
        }
        return arrayList;
    }

    private List<SceneAction> getDelayAction() {
        ArrayList arrayList = new ArrayList();
        SceneAction sceneAction = new SceneAction();
        sceneAction.setName(getString(R.string.delay));
        sceneAction.setObjectName("");
        sceneAction.setId("sc.delay");
        sceneAction.setLast(true);
        sceneAction.setType(ActionType.DELAY);
        SceneAction sceneAction2 = new SceneAction();
        sceneAction2.setId(IcyHeaders.REQUEST_HEADER_ENABLE_METADATA_VALUE);
        sceneAction2.setUiType(UiType.INPUT);
        sceneAction2.setInputType(InputType.INT);
        sceneAction2.setMax(300);
        sceneAction2.setMin(1);
        sceneAction2.setName("");
        sceneAction2.setParentId(sceneAction.getId());
        sceneAction2.setUnit(getString(R.string.second));
        sceneAction2.setLast(null);
        sceneAction.addComponent(sceneAction2);
        arrayList.add(sceneAction);
        arrayList.add(sceneAction2);
        return arrayList;
    }

    private SceneAction getChangeProfileAction(String str) {
        SceneAction sceneAction = new SceneAction();
        sceneAction.setName(getString(R.string.desktop_switch));
        sceneAction.setObjectName("Corebar");
        sceneAction.setType(ActionType.CHANGE_PROFILE);
        sceneAction.setLast(true);
        sceneAction.setId("profile");
        SceneAction sceneAction2 = new SceneAction();
        sceneAction2.setUiType(UiType.SELECT);
        List<SceneActionOption> list = (List) SharedPreferencesUtils.getIns().getData().getProfiles().stream().map(new Function() { // from class: com.ultrabar.launch.common.communication.message.scene.GetSceneActionMessage$$ExternalSyntheticLambda0
            @Override // java.util.function.Function
            public final Object apply(Object obj) {
                return GetSceneActionMessage.lambda$getChangeProfileAction$3((Profile) obj);
            }
        }).collect(Collectors.toList());
        sceneAction2.setId(IcyHeaders.REQUEST_HEADER_ENABLE_METADATA_VALUE);
        sceneAction2.setInputType(InputType.STR);
        sceneAction2.setOptions(list);
        sceneAction2.setName("");
        sceneAction.setParentId(str);
        sceneAction.addComponent(sceneAction2);
        return sceneAction;
    }

    static /* synthetic */ SceneActionOption lambda$getChangeProfileAction$3(Profile profile) {
        SceneActionOption sceneActionOption = new SceneActionOption();
        sceneActionOption.setLabel(profile.getName());
        sceneActionOption.setValue(profile.getId());
        return sceneActionOption;
    }

    private SceneAction getPCControlAction(String str) {
        SceneAction sceneAction = new SceneAction();
        sceneAction.setName(getString(R.string.pc_control));
        sceneAction.setObjectName("Corebar");
        sceneAction.setLast(true);
        sceneAction.setType(ActionType.PC_CONTROL);
        sceneAction.setId(IcyHeaders.REQUEST_HEADER_ENABLE_METADATA_VALUE);
        sceneAction.setParentId(str);
        return sceneAction;
    }

    private SceneAction getPluginAction(String str) {
        SceneAction sceneAction = new SceneAction();
        sceneAction.setName(getString(R.string.plugin_widget));
        sceneAction.setObjectName("Corebar");
        sceneAction.setLast(true);
        sceneAction.setType(ActionType.PLUGIN_WIDGET);
        sceneAction.setId(IcyHeaders.REQUEST_HEADER_ENABLE_METADATA_VALUE);
        sceneAction.setParentId(str);
        return sceneAction;
    }

    private List<SceneAction> getCoreBarAction() {
        ArrayList arrayList = new ArrayList();
        SceneAction sceneAction = new SceneAction();
        sceneAction.setName("CoreBar");
        sceneAction.setId("sc.corebar");
        sceneAction.setLast(false);
        SceneAction sceneAction2 = new SceneAction();
        sceneAction2.setName(getString(R.string.screen_bright));
        sceneAction2.setObjectName("Corebar");
        sceneAction2.setLast(true);
        sceneAction2.setType(ActionType.BRIGHT);
        sceneAction2.setId(CorebarActionId.COREBAR_ID);
        SceneAction sceneAction3 = new SceneAction();
        sceneAction3.setUiType(UiType.SEEKBAR);
        sceneAction3.setInputType(InputType.INT);
        sceneAction3.setMax(100);
        sceneAction3.setId(CorebarActionId.BRIGHT_ID);
        sceneAction3.setName("");
        sceneAction3.setMin(1);
        sceneAction2.setParentId(sceneAction.getId());
        sceneAction2.addComponent(sceneAction3);
        SceneAction sceneAction4 = new SceneAction();
        sceneAction4.setName(getString(R.string.volume));
        sceneAction4.setObjectName("Corebar");
        sceneAction4.setLast(true);
        sceneAction4.setType(ActionType.VOLUME);
        sceneAction4.setId(CorebarActionId.COREBAR_ID);
        SceneAction sceneAction5 = new SceneAction();
        sceneAction5.setUiType(UiType.SEEKBAR);
        sceneAction5.setInputType(InputType.INT);
        sceneAction5.setMax(100);
        sceneAction5.setId(CorebarActionId.VOLUME_ID);
        sceneAction5.setName("");
        sceneAction5.setMin(1);
        sceneAction4.setParentId(sceneAction.getId());
        sceneAction4.addComponent(sceneAction5);
        arrayList.add(sceneAction);
        arrayList.add(sceneAction2);
        arrayList.add(sceneAction4);
        arrayList.add(sceneAction5);
        return arrayList;
    }

    private List<SceneAction> getScene() {
        ArrayList arrayList = new ArrayList();
        SceneAction sceneAction = new SceneAction();
        sceneAction.setName(getString(R.string.scene));
        sceneAction.setId(AIUIConstant.KEY_SCENE);
        sceneAction.setLast(false);
        List<SceneAction> haScene = getHaScene();
        List<SceneAction> localScene = getLocalScene();
        arrayList.add(sceneAction);
        arrayList.addAll(localScene);
        arrayList.addAll(haScene);
        return arrayList;
    }

    private List<SceneAction> getLocalScene() {
        List<Scene> scenes = SharedPreferencesUtils.getIns().getData().getScenes();
        ArrayList arrayList = new ArrayList();
        if (scenes != null && !scenes.isEmpty()) {
            SceneAction sceneAction = new SceneAction();
            sceneAction.setName(getString(R.string.scene_local));
            sceneAction.setId("local.scene");
            sceneAction.setParentId(AIUIConstant.KEY_SCENE);
            sceneAction.setLast(true);
            sceneAction.setType(ActionType.SCENE);
            sceneAction.setObjectName(sceneAction.getName());
            List<SceneActionOption> list = (List) scenes.stream().map(new Function() { // from class: com.ultrabar.launch.common.communication.message.scene.GetSceneActionMessage$$ExternalSyntheticLambda2
                @Override // java.util.function.Function
                public final Object apply(Object obj) {
                    return GetSceneActionMessage.lambda$getLocalScene$4((Scene) obj);
                }
            }).collect(Collectors.toList());
            SceneAction sceneAction2 = new SceneAction();
            sceneAction2.setOptions(list);
            sceneAction2.setId(CmcdConfiguration.KEY_SESSION_ID);
            sceneAction2.setName("");
            sceneAction2.setUiType(UiType.SELECT);
            sceneAction2.setInputType(InputType.STR);
            sceneAction.addComponent(sceneAction2);
            arrayList.add(sceneAction);
        }
        return arrayList;
    }

    static /* synthetic */ SceneActionOption lambda$getLocalScene$4(Scene scene) {
        return new SceneActionOption(scene.getName(), scene.getId());
    }

    private List<SceneAction> getHaScene() {
        ArrayList arrayList = new ArrayList();
        SceneAction sceneAction = new SceneAction();
        sceneAction.setName(getString(R.string.scene_ha));
        sceneAction.setParentId(AIUIConstant.KEY_SCENE);
        sceneAction.setId("ha.scene");
        sceneAction.setLast(true);
        sceneAction.setType(ActionType.SCENE);
        sceneAction.setObjectName(sceneAction.getName());
        ArrayList arrayList2 = new ArrayList();
        for (Device device : DeviceManager.getInstance().getDevice()) {
            if (device.getDeviceType() == DeviceEnum.SCENE) {
                SceneActionOption sceneActionOption = new SceneActionOption();
                sceneActionOption.setLabel(device.getName());
                sceneActionOption.setValue(device.getId());
                arrayList2.add(sceneActionOption);
            }
        }
        if (arrayList2.isEmpty()) {
            return arrayList;
        }
        SceneAction sceneAction2 = new SceneAction();
        sceneAction2.setOptions(arrayList2);
        sceneAction2.setId(CmcdConfiguration.KEY_SESSION_ID);
        sceneAction2.setName("");
        sceneAction2.setUiType(UiType.SELECT);
        sceneAction2.setInputType(InputType.STR);
        sceneAction.addComponent(sceneAction2);
        arrayList.add(sceneAction);
        return arrayList;
    }

    private List<SceneAction> getModuleAction() {
        ArrayList arrayList = new ArrayList();
        SceneAction sceneAction = new SceneAction();
        sceneAction.setName(getString(R.string.modules));
        sceneAction.setId("sc.module");
        sceneAction.setLast(false);
        DeviceManager deviceManager = DeviceManager.getInstance();
        for (Device device : deviceManager.getDevice()) {
            if (device.getDeviceType() == DeviceEnum.VIVO_CUBE) {
                deviceManager.getOperation(device.getDeviceType());
            }
        }
        if (!arrayList.isEmpty()) {
            arrayList.add(sceneAction);
        }
        return arrayList;
    }

    private List<SceneAction> getDeviceAction() {
        List<SceneAction> actionParameters;
        ArrayList arrayList = new ArrayList();
        SceneAction sceneAction = new SceneAction();
        sceneAction.setName(getString(R.string.device));
        sceneAction.setId("sc.devices");
        sceneAction.setLast(false);
        SceneAction sceneAction2 = new SceneAction();
        sceneAction2.setName(getString(R.string.sw));
        sceneAction2.setId("sc.devices.sw");
        sceneAction2.setParentId(sceneAction.getId());
        sceneAction2.setLast(false);
        SceneAction sceneAction3 = new SceneAction();
        sceneAction3.setName(getString(R.string.light));
        sceneAction3.setId("sc.devices.light");
        sceneAction3.setParentId(sceneAction.getId());
        sceneAction3.setLast(false);
        SceneAction sceneAction4 = new SceneAction();
        sceneAction4.setName(getString(R.string.fan));
        sceneAction4.setId("sc.devices.fan");
        sceneAction4.setParentId(sceneAction.getId());
        sceneAction4.setLast(false);
        SceneAction sceneAction5 = new SceneAction();
        sceneAction5.setName(getString(R.string.ac));
        sceneAction5.setId("sc.devices.air");
        sceneAction5.setParentId(sceneAction.getId());
        sceneAction5.setLast(false);
        SceneAction sceneAction6 = new SceneAction();
        sceneAction6.setName(getString(R.string.curtain));
        sceneAction6.setId("sc.devices.curtain");
        sceneAction6.setParentId(sceneAction.getId());
        sceneAction6.setLast(false);
        SceneAction sceneAction7 = new SceneAction();
        sceneAction7.setName(getString(R.string.audio_player));
        sceneAction7.setId("sc.devices.audio");
        sceneAction7.setParentId(sceneAction.getId());
        sceneAction7.setLast(false);
        SceneAction sceneAction8 = new SceneAction();
        sceneAction8.setName(getString(R.string.find_vivo_key));
        sceneAction8.setId("sc.devices.vivo");
        sceneAction8.setParentId(sceneAction.getId());
        sceneAction8.setLast(false);
        SceneAction sceneAction9 = new SceneAction();
        sceneAction9.setName(getString(R.string.module_pc_boot));
        sceneAction9.setId("sc.devices.pcboot");
        sceneAction9.setParentId(sceneAction.getId());
        sceneAction9.setLast(false);
        arrayList.add(sceneAction2);
        arrayList.add(sceneAction3);
        arrayList.add(sceneAction5);
        arrayList.add(sceneAction6);
        arrayList.add(sceneAction4);
        arrayList.add(sceneAction7);
        arrayList.add(sceneAction8);
        arrayList.add(sceneAction9);
        DeviceManager deviceManager = DeviceManager.getInstance();
        for (Device device : deviceManager.getDevice()) {
            IOperation operation = deviceManager.getOperation(device.getDeviceType());
            if (operation != null && (actionParameters = operation.getActionParameters(device)) != null) {
                arrayList.addAll(actionParameters);
            }
        }
        if (!arrayList.isEmpty()) {
            arrayList.add(sceneAction);
        }
        return arrayList;
    }
}