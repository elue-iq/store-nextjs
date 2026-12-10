// swift-tools-version: 5.9
import PackageDescription

// The app's Capacitor packages. Written by hand (not by `cap sync`): the packages are copied into
// mobile/ios/vendor so the project opens and builds in Xcode with nothing else installed.
// Capacitor 9.1.1, @capacitor/push-notifications 9.0.2. See mobile/README.md to update them.
let package = Package(
    name: "CapApp-SPM",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "CapApp-SPM",
            targets: ["CapApp-SPM"])
    ],
    dependencies: [
        .package(name: "capacitor-ios", path: "../../vendor/capacitor-ios"),
        .package(name: "CapacitorPushNotifications", path: "../../vendor/push-notifications")
    ],
    targets: [
        .target(
            name: "CapApp-SPM",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-ios"),
                .product(name: "CapacitorPushNotifications", package: "CapacitorPushNotifications")
            ]
        )
    ]
)
