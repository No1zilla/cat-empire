import Foundation
import Vision
import CoreImage
let a = CommandLine.arguments
let ctx = CIContext()
var i = 1
while i + 1 < a.count {
    let inURL = URL(fileURLWithPath: a[i]), outURL = URL(fileURLWithPath: a[i+1]); i += 2
    let req = VNGenerateForegroundInstanceMaskRequest()
    let h = VNImageRequestHandler(url: inURL)
    do {
        try h.perform([req])
        guard let r = req.results?.first else { print("NOMASK \(inURL.lastPathComponent)"); continue }
        let buf = try r.generateMaskedImage(ofInstances: r.allInstances, from: h, croppedToInstancesExtent: true)
        let img = CIImage(cvPixelBuffer: buf)
        try ctx.writePNGRepresentation(of: img, to: outURL, format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
        print("ok \(outURL.lastPathComponent) \(Int(img.extent.width))x\(Int(img.extent.height))")
    } catch { print("ERR \(inURL.lastPathComponent) \(error)") }
}
