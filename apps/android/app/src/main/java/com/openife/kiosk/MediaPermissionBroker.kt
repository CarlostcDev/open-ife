package com.openife.kiosk

import android.Manifest
import android.content.pm.PackageManager
import android.webkit.PermissionRequest
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts

internal class MediaPermissionBroker(
    private val activity: ComponentActivity,
    private val isTrusted: (String) -> Boolean,
) {
    private data class Pending(val request: PermissionRequest, val permissions: Map<String, String>)

    private var pending: Pending? = null
    private var permissionDialogOpen = false
    private val launcher = activity.registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        permissionDialogOpen = false
        val operation = pending ?: return@registerForActivityResult
        pending = null
        if (isTrusted(operation.request.origin.toString()) && operation.permissions.values.all(::hasPermission)) {
            operation.request.grant(operation.permissions.keys.toTypedArray())
        } else {
            operation.request.deny()
        }
    }

    fun request(request: PermissionRequest) {
        if (permissionDialogOpen || !isTrusted(request.origin.toString())) {
            request.deny()
            return
        }
        val resources = request.resources.toSet()
        if (resources.isEmpty() || !allowedResources.keys.containsAll(resources)) {
            request.deny()
            return
        }
        val permissions = allowedResources.filterKeys(resources::contains)
        val missing = permissions.values.filterNot(::hasPermission).distinct()
        if (missing.isEmpty()) {
            request.grant(permissions.keys.toTypedArray())
            return
        }
        pending = Pending(request, permissions)
        permissionDialogOpen = true
        launcher.launch(missing.toTypedArray())
    }

    fun cancel(request: PermissionRequest) {
        if (pending?.request === request) pending = null
    }

    fun clear() {
        val operation = pending
        pending = null
        operation?.request?.deny()
    }

    private fun hasPermission(permission: String) = activity.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

    private companion object {
        val allowedResources = mapOf(
            PermissionRequest.RESOURCE_AUDIO_CAPTURE to Manifest.permission.RECORD_AUDIO,
            PermissionRequest.RESOURCE_VIDEO_CAPTURE to Manifest.permission.CAMERA,
        )
    }
}
