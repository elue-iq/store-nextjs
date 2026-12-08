// swift-tools-version: 5.9
import PackageDescription

// @capacitor/push-notifications 9.0.2, copied here so the app builds in Xcode without npm.
let package = Package(
    name: "CapacitorPushNotifications",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "CapacitorPushNotifications",
            targets: ["PushNotificationsPlugin"])
    ],
    dependencies: [
        .package(name: "capacitor-ios", path: "../capacitor-ios")
    ],
    targets: [
        .target(
            name: "PushNotificationsPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-ios")
            ],
            path: "ios/Sources/PushNotificationsPlugin")
    ]
)
