package com.openife.kiosk

import android.app.Activity
import android.app.ActivityManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.UserManager

internal class DeviceKiosk(private val activity: Activity) {
    private val manager = activity.getSystemService(DevicePolicyManager::class.java)
    private val tasks = activity.getSystemService(ActivityManager::class.java)
    private val admin = ComponentName(activity, KioskAdminReceiver::class.java)

    fun configureOwner() {
        val packageName = activity.packageName
        if (!manager.isDeviceOwnerApp(packageName)) return

        manager.setLockTaskPackages(admin, arrayOf(packageName))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val features = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                DevicePolicyManager.LOCK_TASK_FEATURE_BLOCK_ACTIVITY_START_IN_TASK
            } else {
                DevicePolicyManager.LOCK_TASK_FEATURE_NONE
            }
            manager.setLockTaskFeatures(admin, features)
            manager.addUserRestriction(admin, UserManager.DISALLOW_SYSTEM_ERROR_DIALOGS)
        }
        manager.addUserRestriction(admin, UserManager.DISALLOW_CREATE_WINDOWS)
        manager.addUserRestriction(admin, UserManager.DISALLOW_ADD_USER)

        val activityNamespace = activity.javaClass.name.substringBeforeLast('.')
        val home = ComponentName(packageName, "$activityNamespace.KioskHomeActivity")
        val filter = IntentFilter(Intent.ACTION_MAIN).apply {
            addCategory(Intent.CATEGORY_HOME)
            addCategory(Intent.CATEGORY_DEFAULT)
        }
        activity.packageManager.setComponentEnabledSetting(home, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP)
        manager.addPersistentPreferredActivity(admin, filter, home)
    }

    fun enterLockTask() {
        if (tasks.lockTaskModeState == ActivityManager.LOCK_TASK_MODE_NONE && manager.isLockTaskPermitted(activity.packageName)) {
            activity.startLockTask()
        }
    }
}
