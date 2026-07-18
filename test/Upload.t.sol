// test/Upload.t.sol
pragma solidity ^0.8.13;
import "forge-std/Test.sol";
import "../src/Upload.sol";

contract UploadTest is Test {
    Upload upload;

    function setUp() public {
        upload = new Upload();
    }

    function testAddAndDisplay() public {
        upload.add(address(this), "ipfs://Qm123...");
        string[] memory files = upload.display(address(this));
        assertEq(files[0], "ipfs://Qm123...");
    }

    function testAllowAccess() public {
        address other = address(0xBEEF);
        upload.allow(other);
        upload.add(address(this), "ipfs://Qm456...");
        vm.prank(other);
        string[] memory files = upload.display(address(this));
        assertEq(files[0], "ipfs://Qm456...");
    }
}
